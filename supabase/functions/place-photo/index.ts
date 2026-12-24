// place-photo: a Google Places photo for a venue that has no photo of its own.
//
// Policy this follows (Places API (New)):
//  - The photo name and the photo URI are never stored: every display asks Google again.
//    The place ID (allowed to be stored) is the only Google value Purday keeps.
//  - The photographer's attribution (authorAttributions) is returned with every photo, and the
//    app shows it wherever the photo appears, with a "Google Maps" link to the place.
//  - Venues with their own cover never get a Google photo here: own photos stay preferred.
// Cost controls: the photo list comes from Place Details with field mask "photos" (Essentials IDs
// Only: free, unlimited). Only the media request is billed, and each one first reserves a slot
// with google_photo_take() (kill switch + daily + monthly limits). Concurrent requests for the
// same photo share one Google call.
// Keep this file pure ASCII (the deploy tool rejects other characters).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inflight = new Map<string, Promise<unknown>>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: { v?: string; i?: number; kind?: string };
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  const v = String(body.v ?? "");
  const i = Math.max(0, Math.floor(Number(body.i ?? 0)) || 0);
  const kind = body.kind === "gallery" ? "gallery" : "card";
  if (!UUID.test(v)) return json({ error: "venue" }, 400);
  const key = `${v}:${i}:${kind}`;
  if (!inflight.has(key)) inflight.set(key, serve(v, i, kind).finally(() => inflight.delete(key)));
  try { return json(await inflight.get(key)); } catch (e) { return json({ error: String((e as Error).message).slice(0, 120) }, 500); }
});

// Google's error status and reason only (never the key or the request URL).
function googleReason(text: string) {
  try { const e = JSON.parse(text).error ?? {}; return `${e.status ?? ""} ${(e.details?.[0]?.reason ?? "")} ${String(e.message ?? "").slice(0, 160)}`.trim(); } catch { return ""; }
}

async function serve(v: string, i: number, kind: string) {
  const apiKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  if (!apiKey) return { status: "disabled" };
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await db.from("google_photo_config").select("enabled, card_width, gallery_width, gallery_max").eq("id", 1).maybeSingle();
  if (!cfg?.enabled) return { status: "disabled" };
  if (i > cfg.gallery_max || (kind === "card" && i > 0)) return { status: "none" };
  const { data: venue } = await db.from("venues").select("google_place_id, cover_image_url, image_urls, is_stub").eq("id", v).maybeSingle();
  if (!venue || venue.is_stub || !venue.google_place_id) return { status: "none" };
  if (venue.cover_image_url || (venue.image_urls ?? []).length) return { status: "own_photo" }; // never over the venue's own photo
  const pid = String(venue.google_place_id);

  // Free lookup: the place's current photo list (names expire, so it is fetched each time).
  const det = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(pid)}`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "photos" },
  });
  if (!det.ok) { await db.rpc("google_photo_note", { p_outcome: "failed" }); return { status: "error", step: "details", code: det.status, reason: googleReason(await det.text()) }; }
  const photos = ((await det.json()).photos ?? []) as Array<{ name: string; widthPx?: number; heightPx?: number; authorAttributions?: Array<{ displayName?: string; uri?: string }> }>;
  const photo = photos[i];
  if (!photo) { if (i === 0) await db.rpc("google_photo_note", { p_outcome: "no_photo" }); return { status: "none", count: photos.length }; }

  const { data: gate } = await db.rpc("google_photo_take");
  if (gate !== "ok") return { status: gate ?? "disabled" };

  const width = kind === "gallery" ? cfg.gallery_width : cfg.card_width;
  const media = await fetch(`https://places.googleapis.com/v1/${photo.name}/media?maxWidthPx=${width}&skipHttpRedirect=true&key=${apiKey}`);
  if (!media.ok) { await db.rpc("google_photo_note", { p_outcome: "failed" }); return { status: "error", step: "media", code: media.status, reason: googleReason(await media.text()) }; }
  const { photoUri } = await media.json();
  if (!photoUri) { await db.rpc("google_photo_note", { p_outcome: "failed" }); return { status: "error" }; }
  await db.rpc("google_photo_note", { p_outcome: "served" });
  return {
    status: "ok",
    url: photoUri,
    width: photo.widthPx ?? null,
    height: photo.heightPx ?? null,
    attributions: (photo.authorAttributions ?? []).map((a) => ({ name: a.displayName ?? "", uri: a.uri ?? null })),
    mapsUrl: `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(pid)}`,
    count: Math.min(photos.length, cfg.gallery_max + 1),
  };
}
