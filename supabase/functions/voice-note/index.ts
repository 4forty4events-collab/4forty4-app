import { createClient } from "jsr:@supabase/supabase-js@2";
import { presign, type Store } from "./s3.ts";

// Voice notes. Actions:
//   status                         does private storage really answer? (until it does, no microphone is drawn)
//   create {id, mime, bytes, durationMs, waveform, peerId | groupId | tripId}  -> { uploadUrl }
//   finish {id}                    checks the stored object, marks it ready to attach
//   play   {id}                    -> { url } valid 2 minutes, only if the caller can read the message
//   purge                          deletes queued recordings (after an unsend)
// The bucket is private and separate from public photos. Keys are random and never returned.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const EXT: Record<string, string> = { "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg" };
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_MS = 305_000; // five minutes, plus the tail of the last chunk
const PER_HOUR = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function store(): Store | null {
  const bucket = Deno.env.get("R2_PRIVATE_BUCKET_NAME");
  // A key of its own, allowed only this bucket. The photo key is the fallback.
  const own = Deno.env.get("VOICE_R2_ACCESS_KEY_ID") && Deno.env.get("VOICE_R2_SECRET_ACCESS_KEY") ? "VOICE_" : "";
  const accessKey = Deno.env.get(`${own}R2_ACCESS_KEY_ID`); const secretKey = Deno.env.get(`${own}R2_SECRET_ACCESS_KEY`);
  const endpoint = Deno.env.get("VOICE_S3_ENDPOINT") ?? (Deno.env.get("R2_ACCOUNT_ID") ? `https://${Deno.env.get("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com` : null);
  // Never the public photo bucket, even if someone sets the same name twice.
  if (!bucket || !accessKey || !secretKey || !endpoint || bucket === Deno.env.get("R2_BUCKET_NAME")) return null;
  return { endpoint, bucket, accessKey, secretKey };
}

// Asks for an object that can't exist. "No such object" means the bucket is there and the key may
// read it; anything else (no bucket, no permission) means voice messages can't work yet.
let checked = { at: 0, ok: false };
async function reachable(s: Store) {
  if (Date.now() - checked.at < (checked.ok ? 600_000 : 30_000)) return checked.ok;
  let ok = false;
  try { const r = await fetch(await presign(s, "GET", "voice/none", 60), { signal: AbortSignal.timeout(5000) }); ok = r.status === 404 && !(await r.text()).includes("NoSuchBucket"); } catch { /* not reachable */ }
  checked = { at: Date.now(), ok };
  return ok;
}

// deno-lint-ignore no-explicit-any
async function purge(admin: any, s: Store) {
  // Uploads never attached to a message: an hour is far longer than any retry.
  const cutoff = new Date(Date.now() - 3600_000).toISOString();
  const { data: stale } = await admin.from("voice_notes").select("id, direct_messages(id), group_messages(id), trip_messages(id)").lt("created_at", cutoff).order("created_at").limit(50);
  const orphans = (stale ?? []).filter((v: { direct_messages: unknown; group_messages: unknown; trip_messages: unknown }) => ![v.direct_messages, v.group_messages, v.trip_messages].some((m) => Array.isArray(m) ? m.length : m)).map((v: { id: string }) => v.id);
  if (orphans.length) await admin.from("voice_notes").delete().in("id", orphans);
  const { data: trash } = await admin.from("voice_note_trash").select("object_key").order("queued_at").limit(50);
  let removed = 0;
  for (const { object_key } of trash ?? []) {
    const r = await fetch(await presign(s, "DELETE", object_key, 60), { method: "DELETE" });
    await r.body?.cancel();
    if (r.ok || r.status === 404) { await admin.from("voice_note_trash").delete().eq("object_key", object_key); removed += 1; }
  }
  return removed;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const url = Deno.env.get("SUPABASE_URL")!;
    const me = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: { user } } = await me.auth.getUser();
    if (!user) return json({ error: "auth" }, 401);
    const s = store();
    if (b.action === "status") return json({ available: !!s && await reachable(s) });
    if (!s) return json({ error: "not_configured" }, 503);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    if (b.action === "purge") return json({ removed: await purge(admin, s) });
    if (!UUID.test(String(b.id ?? ""))) return json({ error: "bad_request" }, 400);

    if (b.action === "create") {
      const ok = EXT[b.mime] && Number.isInteger(b.bytes) && b.bytes > 0 && Number.isInteger(b.durationMs) && b.durationMs >= 500
        && Array.isArray(b.waveform) && b.waveform.length <= 64 && b.waveform.every((n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 100)
        && [b.peerId, b.groupId, b.tripId].filter(Boolean).length === 1 && UUID.test(String(b.peerId || b.groupId || b.tripId));
      if (!ok) return json({ error: "bad_request" }, 400);
      if (b.bytes > MAX_BYTES || b.durationMs > MAX_MS) return json({ error: "too_long" }, 413);
      const { data: allowed } = await (b.tripId ? me.rpc("can_send_voice_trip", { p_trip: b.tripId }) : me.rpc("can_send_voice", { p_peer: b.peerId ?? null, p_group: b.groupId ?? null }));
      if (allowed !== true) return json({ error: "not_allowed" }, 403);

      const { data: old } = await admin.from("voice_notes").select("*").eq("id", b.id).maybeSingle();
      if (old && (old.owner_id !== user.id || old.bytes !== b.bytes || old.mime !== b.mime)) return json({ error: "not_allowed" }, 403);
      if (old?.status === "ready") return json({ ready: true });
      let key = old?.object_key;
      if (!old) {
        const { count, error } = await admin.from("voice_notes").select("id", { count: "exact", head: true }).eq("owner_id", user.id).gte("created_at", new Date(Date.now() - 3600_000).toISOString());
        if (error) return json({ error: "unavailable" }, 503);
        if ((count ?? 0) >= PER_HOUR) return json({ error: "too_many" }, 429);
        key = `voice/${crypto.randomUUID()}.${EXT[b.mime]}`;
        const { error: e } = await admin.from("voice_notes").insert({ id: b.id, owner_id: user.id, peer_id: b.peerId ?? null, group_id: b.groupId ?? null, trip_id: b.tripId ?? null, object_key: key, mime: b.mime, bytes: b.bytes, duration_ms: b.durationMs, waveform: b.waveform });
        if (e) return json({ error: "unavailable" }, 503);
      }
      return json({ uploadUrl: await presign(s, "PUT", key, 300, { "content-length": String(b.bytes), "content-type": b.mime }) });
    }

    if (b.action === "finish") {
      const { data: v } = await admin.from("voice_notes").select("*").eq("id", b.id).eq("owner_id", user.id).maybeSingle();
      if (!v) return json({ error: "not_found" }, 404);
      if (v.status === "ready") return json({ ready: true });
      // Read the first bytes: the size must match, and it must really be an audio container.
      const r = await fetch(await presign(s, "GET", v.object_key, 60), { headers: { range: "bytes=0-63" } });
      if (!r.ok) { await r.body?.cancel(); return json({ error: "not_uploaded" }, 409); }
      const head = new Uint8Array(await r.arrayBuffer());
      const total = Number(r.headers.get("content-range")?.split("/")[1] ?? r.headers.get("content-length"));
      const at = (i: number, t: string) => [...t].every((c, j) => head[i + j] === c.charCodeAt(0));
      const real = v.mime === "audio/mp4" ? at(4, "ftyp") : v.mime === "audio/ogg" ? at(0, "OggS") : head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
      if (total !== v.bytes || !real) {
        await admin.from("voice_notes").delete().eq("id", v.id); await purge(admin, s);
        return json({ error: "bad_audio" }, 422);
      }
      const { error } = await admin.from("voice_notes").update({ status: "ready" }).eq("id", v.id);
      return error ? json({ error: "unavailable" }, 503) : json({ ready: true });
    }

    if (b.action === "play") {
      // Asked as the caller, so RLS answers: membership, blocks, unsent.
      const { data: seen } = await me.from("voice_notes").select("id").eq("id", b.id).maybeSingle();
      if (!seen) return json({ error: "not_found" }, 404);
      const { data: v } = await admin.from("voice_notes").select("object_key").eq("id", b.id).single();
      return json({ url: await presign(s, "GET", v!.object_key, 120), expiresIn: 120 });
    }
    return json({ error: "bad_request" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "unexpected" }, 500);
  }
});
