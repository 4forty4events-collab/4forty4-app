// The one place that decides which URL loads a photo, and at what size.
//
// Purday's own photos live in R2. The database keeps their public r2.dev URLs (never
// rewritten), but r2.dev is rate-limited and serves the full original (often ~1 MB). So a
// photo on our bucket is delivered through img.purday.app (the same bucket on a custom
// domain) with Cloudflare image resizing:
//   https://img.purday.app/cdn-cgi/image/width=400,quality=75,format=auto/listings/google/<id>.jpg
// The untouched r2.dev original stays as the fallback if the resized copy ever fails.
//
// A Wikimedia Commons thumbnail is asked for at the smaller size Commons itself makes (330 / 500 /
// 960), with the stored URL as the fallback: a card is 40 to 80 KB instead of 300 to 500.
//
// Any other URL (a business's website, Google, Supabase storage) is returned exactly as given: it
// is not ours to resize, and its source must stay intact.
//
// Sizes (CSS pixels of the widest place each is shown):
//   'card'  400   Discover cards, rows, thumbnails, map and picker previews
//   'hero'  800   the photo hero on a place, outing or event page
//   'full'  1600  the full-screen photo viewer
// Older callers' names still work: 'w800' = card, 'w1600' = hero.
//
// Cards on sharp screens: when the caller knows the rendered width (CSS px) and the device
// pixel ratio, a card asks for the smallest of 400 / 600 / 800 that covers width x ratio.
// A 360 px card on a 1x desktop stays 400; on a 2-3x phone it gets 800. Only three steps, so
// a resize rarely changes the URL (and CoverImage never steps down once a size has loaded).

export const R2_PUBLIC = 'https://pub-df4dc318b10c45a7b70d95d32305f204.r2.dev';
export const IMG_BASE = 'https://img.purday.app';
// Openly licensed photos of places kept with the website itself (public/photos), resized the same way.
export const SITE_PHOTOS = 'https://purday.app/photos/';
export const WIDTHS = { card: 400, hero: 800, full: 1600 };
export const CARD_STEPS = [400, 600, 800];
const ALIASES = { w800: 'card', w1600: 'hero' };
const QUALITY = 75;

function sizeOf(variant, fit) {
  const v = ALIASES[variant] ?? variant;
  if ((v === 'card' || !WIDTHS[v]) && fit?.width > 0) {
    const need = fit.width * Math.max(1, fit.dpr || 1);
    return CARD_STEPS.find((w) => w >= need) ?? CARD_STEPS[CARD_STEPS.length - 1];
  }
  return WIDTHS[v] ?? WIDTHS.card;
}

// The path of a photo on our bucket ("/listings/..."), or null for anything else.
function ownPath(url) {
  if (typeof url !== 'string') return null;
  if (url.startsWith(SITE_PHOTOS)) return `/${url}`;
  if (url.startsWith(`${R2_PUBLIC}/`)) return url.slice(R2_PUBLIC.length);
  if (url.startsWith(`${IMG_BASE}/`) && !url.startsWith(`${IMG_BASE}/cdn-cgi/`)) return url.slice(IMG_BASE.length);
  return null;
}

// Commons' own thumbnail at a smaller step, or the same URL when it is not one or is small already.
const COMMONS = /^(https:\/\/(?:thumb|upload)\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+\/)(\d+)(px-[^/]+)$/;
function commonsThumb(url, want) {
  const m = COMMONS.exec(url); if (!m) return url;
  const w = [330, 500, 960].find((s) => s >= want);
  return w && w < Number(m[2]) ? `${m[1]}${w}${m[3]}` : url;
}

// The URL to load for `url` shown at `variant`. Already-resized and external URLs pass through.
// fit (optional): { width: rendered CSS px, dpr: device pixel ratio } - cards only.
export function imageVariant(url, variant = 'card', fit) {
  const p = ownPath(url);
  if (!p) return typeof url === 'string' ? commonsThumb(url, sizeOf(variant, fit)) : url;
  return `${IMG_BASE}/cdn-cgi/image/width=${sizeOf(variant, fit)},quality=${QUALITY},format=auto${p}`;
}

// Ordered sources for one photo: the resized copy first, then the r2.dev original if the
// resized copy fails. External photos have one source, themselves.
export function imageSources(url, variant = 'card', fit) {
  if (!url || typeof url !== 'string') return [];
  const v = imageVariant(url, variant, fit);
  if (v === url) return [url];
  const p = ownPath(url);
  return [v, p && !url.startsWith(SITE_PHOTOS) ? `${R2_PUBLIC}${p}` : url];
}
