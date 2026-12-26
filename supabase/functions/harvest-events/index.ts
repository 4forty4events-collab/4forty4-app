import { createClient } from "jsr:@supabase/supabase-js@2";
// @ts-nocheck: plain JS shared with the app (scripts/sync-harvest.mjs)
import { scanOrganiser, verdictFor } from "./lib/harvest.js";
import { extractEvents } from "./lib/jsonld.js";
import { createReader } from "./lib/reader.js";
import { missesAfter, nextCheck } from "./lib/schedule.js";
import { canPublishAlone } from "./lib/quality.js";
import { findDates, statusIn } from "./lib/listing.js";

// Finds events on organisers' own public pages. For admins, and for the schedule. Actions:
//   scan    {organiserIds}  up to 8 at a time; finds go to event_finds for review
//   refresh {}              re-reads the pages of upcoming published events; anything changed
//                           comes back as an "updated" item. A page that stopped mentioning
//                           an event is counted (events.source_misses), never deleted.
//   due     {}              what the schedule sends (x-scheduler-secret): the sources whose turn it
//                           is, then a few published events. Off until harvest_settings.enabled.
// It publishes nothing, unless the owner has switched on auto_publish: then only finds that are
// certain and meant for everybody (canPublishAlone, checked again by publish_finds). Each item is checked
// against its own page (lib/facts.js): what was read, corrected and left open is stored with it. It reads only public pages, obeys robots.txt, waits between requests,
// and does not touch Instagram or Facebook (posts from there are imported by hand).
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const localHost = Deno.env.get("HARVEST_LOCAL_HOST") ?? null; // local tests only; unset when hosted
const resolve = (h: string) => Deno.resolveDns(h, "A");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!; const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    let { action, organiserIds } = await req.json().catch(() => ({})); let userId: string | null = null; let auto = false;
    const secret = Deno.env.get("SCHEDULER_SECRET"); const given = req.headers.get("x-scheduler-secret");
    if (given != null) { // the schedule: fails closed, may only do its own round
      if (!secret || given !== secret || action !== "due") return json({ error: "auth" }, 401);
      const { data: set, error } = await db.from("harvest_settings").select("enabled, auto_publish").single(); if (error) throw error;
      if (!set.enabled) return json({ off: true }); auto = set.auto_publish;
    } else {
      const me = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
      const { data: { user } } = await me.auth.getUser(); if (!user) return json({ error: "auth" }, 401);
      const { data: admin } = await me.rpc("is_admin"); if (admin !== true) return json({ error: "admin_only" }, 403);
      userId = user.id; if (action === "due") return json({ error: "bad_request" }, 400);
    }
    const started = Date.now(); const getPage = createReader({ fetch, resolve, localHost, deadline: started + 100_000 });
    const since = new Date(Date.now() - 864e5).toISOString();
    const known = async () => {
      const [e, i] = await Promise.all([
        db.from("events").select("id, title, source_url, start_time, end_time, price, status, source_name").gte("visible_until", since).limit(1000),
        db.from("event_finds").select("source_url, title, start_date, end_date, start_time, state, price, host_name, city, place, category, evidence, last_seen, read_at, extracted, parts, touched, event_id").gte("start_date", since.slice(0, 10)).limit(2000)]);
      if (e.error || i.error) throw e.error ?? i.error; return { events: e.data ?? [], items: i.data ?? [] };
    };
    const counts: Record<string, number> = { new: 0, updated: 0, duplicate: 0, conflict: 0, unchanged: 0, expired: 0, to_check: 0, failed: 0, pages: 0 }; const failures: unknown[] = [];

    const scan = async (orgs: any[]) => {
      const { data: run, error: re } = await db.from("event_scans").insert({ action: "scan", started_by: userId, organisers: orgs.length }).select("id").single(); if (re) throw re;
      const { data: gone, error: xe } = await db.rpc("expire_finds"); if (xe) throw xe; counts.expired = gone ?? 0;
      const have = await known(); const sure: string[] = [];
      // A page read well in the last three days waits its turn, unless its date is close.
      const near = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10); const lately = new Date(Date.now() - 3 * 864e5).toISOString();
      const fresh = (f: any) => userId == null && have.items.some((i: any) => i.source_url === f.url && (!f.startDate || i.start_date === f.startDate) && i.read_at && i.read_at > lately && i.start_date > near);
      const results = await Promise.all(orgs.map(async (o) => { try { return { o, r: await scanOrganiser({ name: o.name, pageHash: userId == null ? o.page_hash : null, website: o.website, scanUrls: o.scan_urls, kind: o.kind, city: o.city, types: o.event_types }, { getPage, fresh }) }; } catch (e) { console.error(o.id, e); return { o, r: { items: [], unchanged: [], pages: 0, failure: "unreadable" } }; } }));
      for (const { o, r } of results) {
        counts.pages += r.pages; if (r.failure) { counts.failed += 1; failures.push({ id: o.id, name: o.name, reason: r.failure }); }
        if (r.same) counts.unchanged += 1; // the page says exactly what it said last time
        for (const { repeat_of, ...x } of r.items) {
          const before = have.items.find((i: any) => i.source_url === x.source_url && i.start_date === x.start_date) as any;
          // Published, perhaps corrected by a person, and the page still says what it said then: nothing new.
          const steady = before?.state === "published" && before.extracted && JSON.stringify(Object.entries(before.extracted).sort()) === JSON.stringify(Object.entries(x.extracted).sort());
          const v = steady ? { verdict: "duplicate", event_id: before.event_id } as any : verdictFor({ ...x, repeat_of }, have); if (x.problems.length && v.verdict !== "duplicate") counts.to_check += 1; counts[v.verdict] += 1;
          const row: any = { ...x, notes: v.note ? [...x.notes, v.note] : x.notes, verdict: v.verdict, event_id: v.event_id, organiser_id: o.id, market: o.market, run_id: run!.id, last_seen: new Date().toISOString() };
          const old = before; for (const f of old?.touched ?? []) delete row[f]; // a person typed those
          if (old?.state === "published") row.event_id = v.event_id ?? old.event_id;
          // a rejection stands; something published and unchanged stays published
          const state = old?.state === "rejected" ? "rejected" : v.verdict === "duplicate" && old?.state === "published" ? "published" : "pending";
          const { data: saved, error: ie } = await db.from("event_finds").upsert({ ...row, state }, { onConflict: "source_url,start_date" }).select("id").single(); if (ie) throw ie;
          if (state === "pending" && canPublishAlone({ ...row, verdict: v.verdict })) sure.push(saved!.id);
          if (v.verdict === "duplicate" && v.event_id && v.note !== "same_as_published") await db.from("events").update({ last_verified_at: row.last_seen, source_misses: 0 }).eq("id", v.event_id);
          have.items.push({ ...x, state, last_seen: row.last_seen } as any);
        }
        await db.from("organiser_directory").update({ last_checked_at: new Date().toISOString(), ...(r.pageHash && r.pageHash !== o.page_hash ? { page_hash: r.pageHash, last_changed_at: new Date().toISOString() } : {}), last_result: r.same ? o.last_result : r.failure ?? `${r.items.length + (r.unchanged?.length ?? 0)} found`, ...nextCheck(o, r.same && !/^0 /.test(o.last_result ?? "") ? { ...r, items: [1] } : r) }).eq("id", o.id);
      }
      if (auto && sure.length) { const { data: done, error: pe } = await db.rpc("publish_finds", { p_items: sure.slice(0, 100) }); if (pe) console.error("publish", pe); else counts.published = done.filter((x: any) => ["published", "updated"].includes(x.result)).length; }
      await db.from("event_scans").update({ counts, failures, finished_at: new Date().toISOString() }).eq("id", run!.id);
      return { runId: run!.id, counts: { ...counts }, failures: [...failures] };
    };
    const refresh = async (limit: number) => {
      const { data: evs, error } = await db.from("events").select("id, title, source_url, start_time, end_time, price, status, source_id, start_time_known, source_misses").not("source_url", "is", null).not("source_id", "is", null).gte("visible_until", new Date().toISOString()).order("last_verified_at", { nullsFirst: true }).limit(limit); if (error) throw error;
      const { data: run, error: re } = await db.from("event_scans").insert({ action: "refresh", started_by: userId }).select("id").single(); if (re) throw re;
      let verified = 0; const gone: unknown[] = [];
      for (const e of evs ?? []) {
        if (Date.now() - started > 85_000) break; // the rest come first next time
        const { data: o } = await db.from("organiser_directory").select("*").eq("id", e.source_id).single();
        const r = await scanOrganiser({ scanUrls: [e.source_url], kind: o.kind, city: o.city }, { getPage, maxPages: 1, maxDetails: 0 }).catch(() => ({ items: [], pages: 0, failure: "unreadable" }));
        counts.pages += r.pages; if (r.failure) { counts.failed += 1; failures.push({ id: e.id, name: e.title, reason: r.failure }); continue; }
        const page = await getPage(e.source_url).catch(() => null); const start = Date.parse(e.start_time); const d = new Date(start + 3600e3).toISOString().slice(0, 10);
        const ld = page ? extractEvents(page.html, { pageUrl: page.url, now: 0 }) : []; const hit = r.items.find((x) => x.start_date === d) ?? (ld.length === 1 ? null : undefined);
        const text = page ? page.html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "";
        const still = hit || findDates(text).some((x: { start: string }) => x.start === d);
        if (!still) { const source_misses = missesAfter(e.source_misses, page ? "gone" : "failed"); await db.from("events").update({ source_misses }).eq("id", e.id); gone.push({ id: e.id, name: e.title, reason: page ? "date_gone" : "unreachable" }); continue; }
        const at = text.indexOf(e.title); const status = ld.length === 1 ? (ld[0].soldOut ? "sold_out" : ld[0].status) : at >= 0 ? statusIn(text.slice(at, at + 600)) : e.status;
        if (status !== e.status) {
          counts.updated += 1;
          const { error: ue } = await db.from("event_finds").upsert({ source_url: e.source_url, start_date: d, title: e.title, organiser_id: e.source_id, run_id: run!.id, event_id: e.id, event_status: status, start_time: e.start_time_known ? new Date(start + 3600e3).toISOString().slice(11, 16) : null, verdict: "updated", state: "pending", evidence: ld.length ? "structured" : "page", confidence: ld.length ? 0.95 : 0.85, level: "high", notes: [`status:${e.status}/${status}`], end_date: e.end_time ? new Date(Date.parse(e.end_time) - 1 + 3600e3).toISOString().slice(0, 10) : null, last_seen: new Date().toISOString() }, { onConflict: "source_url,start_date" }); if (ue) throw ue;
        } else { verified += 1; await db.from("events").update({ last_verified_at: new Date().toISOString(), source_misses: 0 }).eq("id", e.id); }
      }
      await db.from("event_scans").update({ counts: { ...counts, verified, gone: gone.length }, failures: [...failures, ...gone], finished_at: new Date().toISOString() }).eq("id", run!.id);
      return { runId: run!.id, counts: { ...counts, verified, gone: gone.length }, failures: [...failures, ...gone] };
    };

    if (action === "scan") {
      const { data: orgs, error } = await db.from("organiser_directory").select("*").in("id", (Array.isArray(organiserIds) ? organiserIds : []).slice(0, 8)).neq("status", "hidden"); if (error) throw error;
      return orgs?.length ? json(await scan(orgs)) : json({ error: "none" }, 400);
    }
    if (action === "refresh") return json(await refresh(20));
    if (action === "due") {
      const now = new Date().toISOString();
      const { data: orgs, error } = await db.from("organiser_directory").select("*").not("website", "is", null).neq("status", "hidden").or(`next_check_at.is.null,next_check_at.lte.${now}`).order("next_check_at", { nullsFirst: true }).limit(5); if (error) throw error;
      // taken before reading, so a slow round and the next one never read the same site together
      if (orgs?.length) await db.from("organiser_directory").update({ next_check_at: new Date(Date.now() + 3600e3).toISOString() }).in("id", orgs.map((o) => o.id));
      const scanned = orgs?.length ? await scan(orgs) : null; for (const k of Object.keys(counts)) counts[k] = 0; failures.length = 0;
      return json({ scanned, refreshed: Date.now() - started < 70_000 ? await refresh(5) : null });
    }
    return json({ error: "bad_request" }, 400);
  } catch (e) { console.error(e); return json({ error: "unexpected" }, 500); }
});
