import { createClient } from "jsr:@supabase/supabase-js@2";

// Calls. Actions:
//   status            are calls configured and switched on?
//   start {kind, target, video}   starts (or joins) the call and gives its token in one trip:
//   join  {callId, camera}        on a slow phone every extra trip costs seconds
//   token {callId}    a LiveKit token for exactly this call and this person; must be used
//                     within 2 minutes (LiveKit renews it while they stay connected)
//   sync  {callId}    makes the room match the database: removes anyone no longer allowed,
//                     gives and takes back cameras, deletes the room of an ended call
// The LiveKit secret exists only here. The room and identity come from the server's own
// rows, never from the request.
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const TTL = 120;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const enc = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(key: string, secret: string, claims: Record<string, unknown>, ttl: number) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = b64(enc.encode(JSON.stringify({ iss: key, nbf: now - 10, exp: now + ttl, ...claims })));
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${head}.${body}.${b64(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`${head}.${body}`))))}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const me = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: { user } } = await me.auth.getUser();
    if (!user) return json({ error: "auth" }, 401);
    const b = (await req.json().catch(() => null)) ?? {};
    const action = b.action; let callId = b.callId;
    const lk = Deno.env.get("LIVEKIT_URL"); const key = Deno.env.get("LIVEKIT_API_KEY"); const secret = Deno.env.get("LIVEKIT_API_SECRET");
    if (action === "status") {
      if (!lk || !key || !secret) return json({ available: false });
      const { data } = await me.rpc("call_options");
      return json({ available: data?.enabled === true, kinds: data?.kinds ?? [], video: data?.video === true, url: data?.enabled === true ? lk : undefined });
    }
    if (!lk || !key || !secret) return json({ error: "not_configured" }, 503);
    // The same database rules as ever, asked as the caller. Asking twice is safe: one live call
    // per conversation, and joining again changes nothing.
    let extra = {}; let entered = false;
    if (action === "start" || action === "join") {
      const rule = (e: { code?: string; message?: string }) => json({ error: "refused", reason: String(e.message ?? "").match(/^[A-Z_]{4,40}$/)?.[0] ?? "UNKNOWN" }, 409);
      let camera = b.camera === true;
      if (action === "start") {
        if (!UUID.test(String(b.target ?? "")) || !["direct", "group", "outing"].includes(b.kind)) return json({ error: "bad_request" }, 400);
        const { data, error } = await me.rpc("start_call", { p_kind: b.kind, p_target: b.target, p_video: b.video === true });
        if (error) return rule(error);
        callId = data.callId; extra = { quiet: data.quiet === true, existing: data.existing === true }; entered = data.existing !== true; camera = b.video === true;
      } else if (!UUID.test(String(callId ?? ""))) return json({ error: "bad_request" }, 400);
      if (!entered) { const { error } = await me.rpc("join_call", { p_call: callId, p_camera: camera }); if (error) return rule(error); }
      entered = true;
    }
    if (!UUID.test(String(callId ?? ""))) return json({ error: "bad_request" }, 400);
    if (!entered && action !== "token" && action !== "sync") return json({ error: "bad_request" }, 400);
    const room = `call-${callId}`;
    // Counts the request and applies the rules, before anything is signed or LiveKit is asked.
    const { data: gate, error: gateError } = await me.rpc("call_token_gate", { p_call: callId, p_kind: action === "sync" ? "sync" : "token" });
    if (gateError) throw gateError;
    const left = entered ? { callId } : {}; // so the app can leave a call it can't get into
    if (gate === "rate") return json({ error: "too_many", ...left }, 429);
    if (gate !== "ok") return json({ error: gate === "off" ? "calls_off" : "not_allowed", ...left }, 403);

    const api = lk.replace(/^ws/, "http").replace(/\/+$/, "");
    const admin = await sign(key, secret, { video: { roomAdmin: true, roomCreate: true, room } }, 60);
    const twirp = (m: string, b: unknown) => fetch(`${api}/twirp/livekit.RoomService/${m}`, { method: "POST", headers: { authorization: `Bearer ${admin}`, "content-type": "application/json" }, body: JSON.stringify(b), signal: AbortSignal.timeout(10_000) });

    if (action !== "sync") {
      // Sound only unless the database has granted this person a camera: LiveKit itself then
      // refuses one. Turning it on later goes through set_call_camera and "sync".
      // The server opens the room, so with LiveKit's automatic room creation off a leftover
      // token cannot reopen a call that has ended. None of these needs another's answer.
      const [{ data: options }, { data: mine }, made, { data: p }] = await Promise.all([
        me.rpc("call_options"), me.from("call_participants").select("camera").eq("call_id", callId).eq("user_id", user.id).maybeSingle(),
        twirp("CreateRoom", { name: room, emptyTimeout: 60, departureTimeout: 20 }), me.from("public_profiles").select("full_name").eq("id", user.id).maybeSingle()]);
      const sources = options?.video === true && mine?.camera === true ? ["microphone", "camera"] : ["microphone"];
      await made.body?.cancel();
      if (!made.ok) return json({ error: "unavailable", callId }, 502);
      const token = await sign(key, secret, {
        sub: user.id, name: p?.full_name ?? "",
        video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false, canPublishSources: sources },
      }, TTL);
      return json({ url: lk, token, expiresIn: TTL, callId, ...extra });
    }

    if (action === "sync") {
      // Anyone who was asked to the call may trigger this: it only ever enforces the database.
      const { data: call } = await me.from("calls").select("id, status").eq("id", callId).maybeSingle();
      if (!call) return json({ error: "not_found" }, 404);
      if (call.status === "ended") { const r = await twirp("DeleteRoom", { room }); await r.body?.cancel(); return json({ closed: true }); }
      const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
      const { data: rows } = await svc.from("call_participants").select("user_id, camera").eq("call_id", callId).eq("state", "joined");
      const { data: options } = await me.rpc("call_options");
      const allowed = new Map((rows ?? []).map((r) => [r.user_id, r.camera === true && options?.video === true]));
      const res = await twirp("ListParticipants", { room });
      const { participants = [] } = res.ok ? await res.json() : {};
      let removed = 0;
      for (const p of participants) if (!allowed.has(p.identity)) { const r = await twirp("RemoveParticipant", { room, identity: p.identity }); await r.body?.cancel(); removed += 1; } else {
        const cam = allowed.get(p.identity)!; const has = (p.permission?.canPublishSources ?? []).map((x: unknown) => String(x).toUpperCase()).includes("CAMERA");
        if (cam === has) continue;
        const r = await twirp("UpdateParticipant", { room, identity: p.identity, permission: { canSubscribe: true, canPublish: true, canPublishData: false, canUpdateMetadata: false, canPublishSources: cam ? ["MICROPHONE", "CAMERA"] : ["MICROPHONE"] } }); await r.body?.cancel();
      }
      return json({ removed });
    }
    return json({ error: "bad_request" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "unexpected" }, 500);
  }
});
