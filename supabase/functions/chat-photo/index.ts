import { createClient } from "jsr:@supabase/supabase-js@2";
import { presign, type Store } from "../voice-note/s3.ts";

// Photos in conversations. Same private bucket and same promise as voice notes: no public address,
// a short-lived link only for someone who can read the message right now.
//   status                                                     does private storage answer?
//   create {id, bytes, width, height, peerId|groupId|tripId}   -> { uploadUrl }
//   finish {id}                                                checks what arrived, marks it ready
//   view   {id}                                                -> { url } valid 10 minutes
//   purge                                                      uploads never sent, and deleted photos
// Only JPEG, made on the sender's device from the picked photo. A file that still carries camera
// data (EXIF: place, time, phone) is refused, so a photo can't give away where it was taken.
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const MAX_BYTES = 3 * 1024 * 1024; const PER_HOUR = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function store(): Store | null {
  const bucket = Deno.env.get("R2_PRIVATE_BUCKET_NAME");
  const own = Deno.env.get("VOICE_R2_ACCESS_KEY_ID") && Deno.env.get("VOICE_R2_SECRET_ACCESS_KEY") ? "VOICE_" : "";
  const accessKey = Deno.env.get(`${own}R2_ACCESS_KEY_ID`); const secretKey = Deno.env.get(`${own}R2_SECRET_ACCESS_KEY`);
  const endpoint = Deno.env.get("VOICE_S3_ENDPOINT") ?? (Deno.env.get("R2_ACCOUNT_ID") ? `https://${Deno.env.get("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com` : null);
  if (!bucket || !accessKey || !secretKey || !endpoint || bucket === Deno.env.get("R2_BUCKET_NAME")) return null; // never the public bucket
  return { endpoint, bucket, accessKey, secretKey };
}
let checked = { at: 0, ok: false };
async function reachable(s: Store) {
  if (Date.now() - checked.at < (checked.ok ? 600_000 : 30_000)) return checked.ok;
  let ok = false;
  try { const r = await fetch(await presign(s, "GET", "photo/none", 60), { signal: AbortSignal.timeout(5000) }); ok = r.status === 404 && !(await r.text()).includes("NoSuchBucket"); } catch { /* not reachable */ }
  checked = { at: Date.now(), ok };
  return ok;
}
// deno-lint-ignore no-explicit-any
async function purge(admin: any, s: Store) {
  const { data: stale } = await admin.from("chat_photos").select("id, direct_messages(id), group_messages(id), trip_messages(id)").lt("created_at", new Date(Date.now() - 3600_000).toISOString()).order("created_at").limit(50);
  const orphans = (stale ?? []).filter((v: Record<string, unknown>) => ![v.direct_messages, v.group_messages, v.trip_messages].some((m) => Array.isArray(m) ? m.length : m)).map((v: { id: string }) => v.id);
  if (orphans.length) await admin.from("chat_photos").delete().in("id", orphans);
  const { data: trash } = await admin.from("voice_note_trash").select("object_key").like("object_key", "photo/%").order("queued_at").limit(50);
  let removed = 0;
  for (const { object_key } of trash ?? []) {
    const r = await fetch(await presign(s, "DELETE", object_key, 60), { method: "DELETE" }); await r.body?.cancel();
    if (r.ok || r.status === 404) { await admin.from("voice_note_trash").delete().eq("object_key", object_key); removed += 1; }
  }
  return removed;
}
// A JPEG whose header section holds no EXIF block (APP1).
function cleanJpeg(b: Uint8Array) {
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return false;
  for (let i = 2; i + 4 < b.length && b[i] === 0xff;) {
    const m = b[i + 1]; if (m === 0xda) return true; // the picture itself starts
    if (m === 0xe1) return false;
    i += 2 + (b[i + 2] << 8 | b[i + 3]);
  }
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({})); const url = Deno.env.get("SUPABASE_URL")!;
    const me = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: { user } } = await me.auth.getUser(); if (!user) return json({ error: "auth" }, 401);
    const s = store();
    if (b.action === "status") return json({ available: !!s && await reachable(s) });
    if (!s) return json({ error: "not_configured" }, 503);
    if (b.action === "create" && !await reachable(s)) return json({ error: "not_configured" }, 503); // keys that can't open the bucket count as none
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    if (b.action === "purge") return json({ removed: await purge(admin, s) });
    if (!UUID.test(String(b.id ?? ""))) return json({ error: "bad_request" }, 400);

    if (b.action === "create") {
      const n = (v: unknown, max: number) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= max;
      const to = [b.peerId, b.groupId, b.tripId].filter(Boolean);
      if (!n(b.width, 4000) || !n(b.height, 4000) || to.length !== 1 || !UUID.test(String(to[0]))) return json({ error: "bad_request" }, 400);
      if (!n(b.bytes, MAX_BYTES)) return json({ error: "too_big" }, 413);
      const { data: allowed } = await me.rpc("can_send_photo", { p_peer: b.peerId ?? null, p_group: b.groupId ?? null, p_trip: b.tripId ?? null });
      if (allowed !== true) return json({ error: "not_allowed" }, 403);
      const { data: old } = await admin.from("chat_photos").select("*").eq("id", b.id).maybeSingle();
      if (old && (old.owner_id !== user.id || old.bytes !== b.bytes)) return json({ error: "not_allowed" }, 403);
      if (old?.status === "ready") return json({ ready: true });
      let key = old?.object_key;
      if (!old) {
        const { count, error } = await admin.from("chat_photos").select("id", { count: "exact", head: true }).eq("owner_id", user.id).gte("created_at", new Date(Date.now() - 3600_000).toISOString());
        if (error) return json({ error: "unavailable" }, 503);
        if ((count ?? 0) >= PER_HOUR) return json({ error: "too_many" }, 429);
        key = `photo/${crypto.randomUUID()}.jpg`;
        const { error: e } = await admin.from("chat_photos").insert({ id: b.id, owner_id: user.id, peer_id: b.peerId ?? null, group_id: b.groupId ?? null, trip_id: b.tripId ?? null, object_key: key, bytes: b.bytes, width: b.width, height: b.height });
        if (e) return json({ error: "unavailable" }, 503);
      }
      return json({ uploadUrl: await presign(s, "PUT", key, 300, { "content-length": String(b.bytes), "content-type": "image/jpeg" }) });
    }
    if (b.action === "finish") {
      const { data: v } = await admin.from("chat_photos").select("*").eq("id", b.id).eq("owner_id", user.id).maybeSingle();
      if (!v) return json({ error: "not_found" }, 404);
      if (v.status === "ready") return json({ ready: true });
      const r = await fetch(await presign(s, "GET", v.object_key, 60), { headers: { range: "bytes=0-65535" } });
      if (!r.ok) { await r.body?.cancel(); return json({ error: "not_uploaded" }, 409); }
      const head = new Uint8Array(await r.arrayBuffer()); const total = Number(r.headers.get("content-range")?.split("/")[1] ?? r.headers.get("content-length"));
      if (total !== v.bytes || !cleanJpeg(head)) { await admin.from("chat_photos").delete().eq("id", v.id); await purge(admin, s); return json({ error: "bad_photo" }, 422); }
      const { error } = await admin.from("chat_photos").update({ status: "ready" }).eq("id", v.id);
      return error ? json({ error: "unavailable" }, 503) : json({ ready: true });
    }
    if (b.action === "view") {
      const { data: seen } = await me.from("chat_photos").select("id").eq("id", b.id).maybeSingle(); // as the caller: RLS answers
      if (!seen) return json({ error: "not_found" }, 404);
      const { data: v } = await admin.from("chat_photos").select("object_key").eq("id", b.id).single();
      return json({ url: await presign(s, "GET", v!.object_key, 600), expiresIn: 600 });
    }
    return json({ error: "bad_request" }, 400);
  } catch (e) { console.error(e); return json({ error: "unexpected" }, 500); }
});
