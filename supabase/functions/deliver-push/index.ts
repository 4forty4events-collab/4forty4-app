import { createClient } from "jsr:@supabase/supabase-js@2";
import { sendWeb } from "./webpush.js";
import { say } from "./words.js";

// deliver-push -- the last mile of the notification pipeline. Sweeps notification
// rows that have not been pushed to devices yet (pushed_at is null), sends them via
// the Expo push service to every registered device of each recipient, then stamps
// pushed_at so they are never re-sent. Runs on a 1-minute pg_cron job.
//
// Auth: FAILS CLOSED. The caller must send the x-scheduler-secret header matching the
// SCHEDULER_SECRET function secret; if that secret is not configured the function
// refuses every request. Deployed with --no-verify-jwt because the secret, not a user
// JWT, is the credential. Uses the service role to bypass RLS.
//
// Delivery bookkeeping:
//  - a notification is stamped only when every message for it was accepted by Expo, or
//    when its user has no device (nothing to try). A failed HTTP batch leaves its
//    notifications unstamped so the next run retries them (the sweep only looks back 2
//    days, so an outage can't turn into an old backlog).
//  - tickets that say DeviceNotRegistered delete that token.
//  - browsers that asked for alerts (web_push_subscriptions) get theirs straight from here, sealed (webpush.js). Without
//    WEB_PUSH_PUBLIC and WEB_PUSH_PRIVATE, or before that table exists, this part does nothing at all.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-scheduler-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const EXPO_ENDPOINT = "https://exp.host/--/api/v2/push/send";
const BATCH = 100;

type Msg = { to: string; title: string; body: string; data: Record<string, unknown>; sound: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const secret = Deno.env.get("SCHEDULER_SECRET");
    if (!secret) return json({ error: "not configured" }, 503);
    if (req.headers.get("x-scheduler-secret") !== secret) return json({ error: "unauthorized" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey);

    const { data: notes, error: nErr } = await admin
      .from("notifications")
      .select("id, user_id, type, title, body, route, venue_id, event_id, payload, read_at")
      .is("pushed_at", null)
      .gte("created_at", new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString())
      .order("created_at", { ascending: true })
      .limit(300);
    if (nErr) throw nErr;
    if (!notes || notes.length === 0) return json({ notifications: 0, messages: 0, accepted: 0 });

    const userIds = [...new Set(notes.map((n) => n.user_id))];
    const { data: tokenRows, error: tErr } = await admin
      .from("push_tokens")
      .select("user_id, token")
      .in("user_id", userIds);
    if (tErr) throw tErr;

    const tokensByUser = new Map<string, string[]>();
    for (const r of tokenRows ?? []) {
      const list = tokensByUser.get(r.user_id) ?? [];
      list.push(r.token);
      tokensByUser.set(r.user_id, list);
    }

    // One message per (notification, device); remember which notification each came from.
    const messages: Msg[] = [];
    const owner: string[] = [];
    const noDevice: string[] = [];
    // Browsers. Something already read inside Purday is not announced again.
    const keys = { pub: Deno.env.get("WEB_PUSH_PUBLIC") ?? "", d: Deno.env.get("WEB_PUSH_PRIVATE") ?? "", contact: "mailto:hello@purday.app" };
    const jobs: Array<{ note: string; sub: { endpoint: string }; message: unknown }> = [];
    const onWeb = new Set<string>();
    if (keys.pub && keys.d) {
      const { data: subs } = await admin.from("web_push_subscriptions").select("user_id, endpoint, p256dh, auth, lang").in("user_id", userIds);
      for (const n of notes) for (const s of subs ?? []) {
        if (s.user_id !== n.user_id || n.read_at) continue;
        const payload = (n.payload ?? {}) as Record<string, unknown>;
        jobs.push({ note: n.id, sub: s, message: { ...say(n, s.lang), lang: s.lang, tag: n.id, data: { notificationId: n.id, route: n.route ?? null, venueId: n.venue_id ?? null, eventId: n.event_id ?? null, ...payload } } });
        onWeb.add(n.id);
      }
    }
    for (const n of notes) {
      const tokens = tokensByUser.get(n.user_id) ?? [];
      if (tokens.length === 0) { if (!onWeb.has(n.id)) noDevice.push(n.id); continue; }
      const payload = (n.payload ?? {}) as Record<string, unknown>;
      const data = { notificationId: n.id, route: n.route ?? null, venueId: n.venue_id ?? null, eventId: n.event_id ?? null, ...payload };
      for (const to of tokens) {
        messages.push({ to, title: n.title, body: n.body ?? "", data, sound: "default" });
        owner.push(n.id);
      }
    }

    const failedNotes = new Set<string>();
    const deadTokens = new Set<string>();
    const errors: string[] = [];
    let accepted = 0;
    for (let i = 0; i < messages.length; i += BATCH) {
      const group = messages.slice(i, i + BATCH);
      const groupOwners = owner.slice(i, i + BATCH);
      let resp: Response | null = null;
      try {
        resp = await fetch(EXPO_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify(group),
        });
      } catch (e) {
        errors.push(`network: ${String((e as Error)?.message ?? e)}`);
      }
      if (!resp || !resp.ok) {
        if (resp) errors.push(`expo http ${resp.status}`);
        groupOwners.forEach((id) => failedNotes.add(id)); // retry next run
        continue;
      }
      const body = await resp.json().catch(() => ({}));
      const tickets: Array<{ status?: string; details?: { error?: string }; message?: string }> = body?.data ?? [];
      tickets.forEach((t, k) => {
        if (t?.status === "ok") { accepted++; return; }
        const err = t?.details?.error ?? t?.message ?? "unknown";
        errors.push(err);
        if (t?.details?.error === "DeviceNotRegistered") deadTokens.add(group[k].to);
        // A per-message error that retrying won't fix (bad token, credentials) is not a
        // reason to resend the notification forever: it is stamped below.
      });
    }

    const web = { sent: 0, gone: 0, later: 0, refused: 0 }; const arrived = new Set<string>(); const waiting = new Set<string>(); const gone = new Set<string>();
    const queue = [...jobs];
    await Promise.all(Array.from({ length: 10 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const r = gone.has(j.sub.endpoint) ? "gone" : await sendWeb(j.sub, j.message, keys).catch(() => "refused"); web[r as keyof typeof web]++;
        if (r === "sent") arrived.add(j.note); if (r === "later") waiting.add(j.note); if (r === "gone") gone.add(j.sub.endpoint);
      }
    }));
    // Tried again only if it reached none of that person's devices: a second copy is worse than one quiet phone.
    waiting.forEach((id) => { if (!arrived.has(id) && !(tokensByUser.get(notes.find((n) => n.id === id)!.user_id) ?? []).length) failedNotes.add(id); });
    if (gone.size) await admin.from("web_push_subscriptions").delete().in("endpoint", [...gone]);

    if (deadTokens.size) await admin.from("push_tokens").delete().in("token", [...deadTokens]);

    const done = notes.map((n) => n.id).filter((id) => !failedNotes.has(id));
    if (done.length) {
      await admin.from("notifications").update({ pushed_at: new Date().toISOString() }).in("id", done);
    }

    return json({
      notifications: notes.length,
      no_device: noDevice.length,
      messages: messages.length,
      accepted,
      retry_later: failedNotes.size,
      pruned_tokens: deadTokens.size,
      web,
      errors: [...new Set(errors)].slice(0, 5),
    });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
