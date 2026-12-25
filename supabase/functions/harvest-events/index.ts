import { createClient } from "jsr:@supabase/supabase-js@2";
// @ts-nocheck: plain JS shared with the app (scripts/sync-harvest.mjs)
import { scanOrganiser, verdictFor } from "./lib/harvest.js";
import { extractEvents } from "./lib/jsonld.js";

// Finds events on organisers' own public pages. Admins only. Actions:
//   scan    {organiserIds}  up to 8 at a time; finds go to event_finds for review
//   refresh {}              re-reads the pages of upcoming published events; anything changed
//                           comes back as an "updated" item. A page that stopped mentioning
//                           an event is reported, never acted on.
// It publishes nothing. It reads only public pages, obeys robots.txt, waits between requests,
// and does not touch Instagram or Facebook (posts from there are imported by hand).
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const UA = "PurdayEventCheck/1.0";
const fail = (reason: string) => Object.assign(new Error(reason), { reason });

// Only public web servers: an address typed into the directory must not reach inside our network.
const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\.|^(::1?$|::ffff:|f[cd]|fe[89ab])/i;
async function assertPublic(u: URL) {
  if (Deno.env.get("HARVEST_LOCAL_HOST") && u.host === Deno.env.get("HARVEST_LOCAL_HOST")) return; // local tests only; unset when hosted
  if (!/^https?:$/.test(u.protocol) || u.username || (u.port && !["80", "443"].includes(u.port))) throw fail("address_refused");
  const h = u.hostname.replace(/^\[|\]$/g, "");
  if (!h.includes(".") && !h.includes(":") || /(^|\.)(localhost|local|internal)$/i.test(h) || PRIVATE.test(h) || /^[\d.x]+$/i.test(h)) throw fail("address_refused");
  if (/(^|\.)(instagram|facebook|tiktok)\.com$/i.test(h)) throw fail("social_by_hand");
  let ips: string[] | null = null;
  try { ips = await Deno.resolveDns(h, "A"); } catch { /* no resolver here: the literal checks above still hold */ }
  if (ips?.some((ip) => PRIVATE.test(ip))) throw fail("address_refused");
}
async function read(url: string, max = 3_000_000) {
  let u = new URL(url); const until = AbortSignal.timeout(20_000);
  for (let hop = 0; hop < 5; hop += 1) {
    await assertPublic(u);
    let r: Response; try { r = await fetch(u, { redirect: "manual", signal: until, headers: { "user-agent": UA, accept: "text/html,text/plain" } }); } catch { throw fail("unreachable"); }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { await r.body?.cancel(); u = new URL(r.headers.get("location")!, u); continue; }
    if (!r.ok) { await r.body?.cancel(); throw fail(`http_${r.status}`); }
    const chunks: Uint8Array[] = []; let n = 0; const rd = r.body!.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { await rd.cancel(); break; } chunks.push(value); }
    const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    return { html: new TextDecoder().decode(all), url: u.href };
  }
  throw fail("too_many_redirects");
}
const robots = new Map<string, string[]>();
async function allowed(url: string) {
  const u = new URL(url);
  if (!robots.has(u.origin)) {
    const rules: string[] = []; try { const t = (await read(`${u.origin}/robots.txt`, 200_000)).html; let me = false; let group = false; if (!/<html/i.test(t)) for (const line of t.split(/\r?\n/)) { const m = /^\s*(user-agent|disallow)\s*:\s*([^#]*)/i.exec(line); if (!m) continue; const v = m[2].trim(); if (m[1].toLowerCase() === "user-agent") { me = (group && me) || v === "*" || /purday/i.test(v); group = true; } else { group = false; if (me && v) rules.push(v); } } } catch { /* none published */ }
    robots.set(u.origin, rules);
  }
  const p = u.pathname + u.search;
  return !robots.get(u.origin)!.some((r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")).test(p));
}
const last = new Map<string, number>();
async function getPage(url: string) {
  const host = new URL(url).host; await assertPublic(new URL(url));
  if (!(await allowed(url))) throw fail("robots");
  const wait = (last.get(host) ?? 0) + 700 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last.set(host, Date.now()); return await read(url);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const me = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: { user } } = await me.auth.getUser(); if (!user) return json({ error: "auth" }, 401);
    const { data: admin } = await me.rpc("is_admin"); if (admin !== true) return json({ error: "admin_only" }, 403);
    const { action, organiserIds } = await req.json().catch(() => ({}));
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    robots.clear();
    const since = new Date(Date.now() - 864e5).toISOString();
    const known = async () => {
      const [e, i] = await Promise.all([
        db.from("events").select("id, title, source_url, start_time, end_time, price, status, source_name").gte("visible_until", since).limit(1000),
        db.from("event_finds").select("source_url, title, start_date, state, price, host_name").gte("start_date", since.slice(0, 10)).limit(2000)]);
      if (e.error || i.error) throw e.error ?? i.error; return { events: e.data ?? [], items: i.data ?? [] };
    };
    const counts: Record<string, number> = { new: 0, updated: 0, duplicate: 0, conflict: 0, failed: 0, pages: 0 }; const failures: unknown[] = [];

    if (action === "scan") {
      const ids = (Array.isArray(organiserIds) ? organiserIds : []).slice(0, 8);
      const { data: orgs, error } = await db.from("organiser_directory").select("*").in("id", ids).neq("status", "hidden"); if (error) throw error;
      if (!orgs?.length) return json({ error: "none" }, 400);
      const { data: run, error: re } = await db.from("event_scans").insert({ action, started_by: user.id, organisers: orgs.length }).select("id").single(); if (re) throw re;
      const have = await known();
      const results = await Promise.all(orgs.map(async (o) => { try { return { o, r: await scanOrganiser({ website: o.website, scanUrls: o.scan_urls, kind: o.kind, city: o.city }, { getPage }) }; } catch (e) { console.error(o.id, e); return { o, r: { items: [], pages: 0, failure: "unreadable" } }; } }));
      for (const { o, r } of results) {
        counts.pages += r.pages; if (r.failure) { counts.failed += 1; failures.push({ id: o.id, name: o.name, reason: r.failure }); }
        for (const x of r.items) {
          const v = verdictFor(x, have); counts[v.verdict] += 1;
          const row = { ...x, notes: v.note ? [...x.notes, v.note] : x.notes, verdict: v.verdict, event_id: v.event_id, organiser_id: o.id, market: o.market, run_id: run!.id, last_seen: new Date().toISOString() };
          const old = have.items.find((i) => i.source_url === x.source_url && i.start_date === x.start_date);
          // a rejection stands; something published and unchanged stays published
          const state = old?.state === "rejected" ? "rejected" : v.verdict === "duplicate" && old?.state === "published" ? "published" : "pending";
          const { error: ie } = await db.from("event_finds").upsert({ ...row, state }, { onConflict: "source_url,start_date" }); if (ie) throw ie;
          if (v.verdict === "duplicate" && v.event_id && v.note !== "same_as_published") await db.from("events").update({ last_verified_at: row.last_seen }).eq("id", v.event_id);
          have.items.push({ source_url: x.source_url, title: x.title, start_date: x.start_date, state, price: x.price, host_name: x.host_name });
        }
        await db.from("organiser_directory").update({ last_checked_at: new Date().toISOString(), last_result: r.failure ?? `${r.items.length} found` }).eq("id", o.id);
      }
      await db.from("event_scans").update({ counts, failures, finished_at: new Date().toISOString() }).eq("id", run!.id);
      return json({ runId: run!.id, counts, failures });
    }

    if (action === "refresh") {
      const { data: evs, error } = await db.from("events").select("id, title, source_url, start_time, end_time, price, status, organiser_id, start_time_known").not("source_url", "is", null).not("organiser_id", "is", null).gte("visible_until", new Date().toISOString()).order("last_verified_at", { nullsFirst: true }).limit(20); if (error) throw error;
      const { data: run, error: re } = await db.from("event_scans").insert({ action, started_by: user.id }).select("id").single(); if (re) throw re;
      let verified = 0; const gone: unknown[] = [];
      for (const e of evs ?? []) {
        const { data: o } = await db.from("organiser_directory").select("*").eq("id", e.organiser_id).single();
        const r = await scanOrganiser({ scanUrls: [e.source_url], kind: o.kind, city: o.city }, { getPage, maxPages: 1, maxDetails: 0 }).catch(() => ({ items: [], pages: 0, failure: "unreadable" }));
        counts.pages += r.pages; if (r.failure) { counts.failed += 1; failures.push({ id: e.id, name: e.title, reason: r.failure }); continue; }
        const page = await getPage(e.source_url).catch(() => null); const start = Date.parse(e.start_time); const d = new Date(start + 3600e3).toISOString().slice(0, 10);
        const ld = page ? extractEvents(page.html, { pageUrl: page.url, now: 0 }) : []; const hit = r.items.find((x) => x.start_date === d) ?? (ld.length === 1 ? null : undefined);
        const { findDates, statusIn } = await import("./lib/listing.js"); const text = page ? page.html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "";
        const still = hit || findDates(text).some((x: { start: string }) => x.start === d);
        if (!still) { gone.push({ id: e.id, name: e.title, reason: "date_gone" }); continue; }
        const at = text.indexOf(e.title); const status = ld.length === 1 ? (ld[0].soldOut ? "sold_out" : ld[0].status) : at >= 0 ? statusIn(text.slice(at, at + 600)) : e.status;
        if (status !== e.status) {
          counts.updated += 1;
          const { error: ue } = await db.from("event_finds").upsert({ source_url: e.source_url, start_date: d, title: e.title, organiser_id: e.organiser_id, run_id: run!.id, event_id: e.id, event_status: status, start_time: e.start_time_known ? new Date(start + 3600e3).toISOString().slice(11, 16) : null, verdict: "updated", state: "pending", evidence: ld.length ? "structured" : "page", notes: [`status:${e.status}/${status}`], end_date: e.end_time ? new Date(Date.parse(e.end_time) - 1 + 3600e3).toISOString().slice(0, 10) : null, last_seen: new Date().toISOString() }, { onConflict: "source_url,start_date" }); if (ue) throw ue;
        } else { verified += 1; await db.from("events").update({ last_verified_at: new Date().toISOString() }).eq("id", e.id); }
      }
      await db.from("event_scans").update({ counts: { ...counts, verified, gone: gone.length }, failures: [...failures, ...gone], finished_at: new Date().toISOString() }).eq("id", run!.id);
      return json({ runId: run!.id, counts: { ...counts, verified, gone: gone.length }, failures: [...failures, ...gone] });
    }
    return json({ error: "bad_request" }, 400);
  } catch (e) { console.error(e); return json({ error: "unexpected" }, 500); }
});
