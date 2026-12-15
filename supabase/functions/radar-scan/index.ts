import { createClient } from "jsr:@supabase/supabase-js@2";

// radar-scan -- Radar alerts. A signed-in user who turned Radar alerts on posts their
// current { lat, lng }; we resolve them from their JWT, run evaluate_radar_proximity
// (match eligible venues + time-gated events, 24h dedupe, queue a notification) as the
// service role for THAT user only, then flush deliver-push so the alert goes out now.
//
// The Radar screen's scan itself does not come through here: it calls the radar_scan
// RPC directly (faster, and it runs under the caller's own RLS), and fetches the
// OpenStreetMap supplement from the device -- overpass-api.de bans shared cloud IP
// ranges, including Supabase's edge, so a server-side OSM fetch is not possible.
//
// ASCII-only source (the Supabase deploy bundler has crashed on non-ASCII before).

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

async function alerts(req: Request, body: Record<string, unknown>) {
  const { lat, lng, radius_m } = body as { lat?: number; lng?: number; radius_m?: number };
  if (typeof lat !== "number" || typeof lng !== "number") return json({ error: "lat and lng (numbers) are required." }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authed = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user } } = await authed.auth.getUser();
  if (!user) return json({ error: "Not authenticated." }, 401);

  const admin = createClient(url, serviceKey);
  const args: Record<string, unknown> = { p_user_id: user.id, p_lat: lat, p_lng: lng };
  if (typeof radius_m === "number") args.p_radius_m = Math.min(Math.max(radius_m, 100), 2000);
  const { data: found, error } = await admin.rpc("evaluate_radar_proximity", args);
  if (error) throw error;

  const queued = (found ?? []).filter((a: { notification_id?: string | null }) => a.notification_id);
  let flushed = false;
  if (queued.length > 0) {
    const secret = Deno.env.get("SCHEDULER_SECRET") ?? "";
    const resp = await fetch(`${url}/functions/v1/deliver-push`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-scheduler-secret": secret },
      body: "{}",
    }).catch(() => null);
    flushed = !!resp?.ok;
  }
  return json({ alerts: found ?? [], queued: queued.length, flushed });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    return await alerts(req, body);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
