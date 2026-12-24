// The one place that decides which URL loads a photo, and at what size.
//
// Purday's own photos live in R2. The database keeps their public r2.dev URLs (never
// rewritten), but r2.dev is rate-limited and serves the full original (often ~1 MB). So a
// photo on our bucket is delivered through img.purday.app (the same bucket on a custom
// domain) with Cloudflare image resizing:
//   https://img.purday.app/cdn-cgi/image/width=400,quality=75,format=auto/listings/google/<id>.jpg
// The untouched r2.dev original stays as the fallback if the resized copy ever fails.
//
// Any other URL (a business's website, Wikimedia Commons, Google, Supabase storage) is
// returned exactly as given: it is not ours to resize, and its source must stay intact.
//
// Sizes (CSS pixels of the widest place each is shown):
//   'card'  400   Discover cards, rows, thumbnails, map and picker previews
//   'hero'  800   the photo hero on a place, outing or event page
//   'full'  1600  the full-screen photo viewer
// Older callers' names still work: 'w800' = card, 'w1600' = hero.

export const R2_PUBLIC = 'https://pub-df4dc318b10c45a7b70d95d32305f204.r2.dev';
export const IMG_BASE = 'https://img.purday.app';
export const WIDTHS = { card: 400, hero: 800, full: 1600 };
const ALIASES = { w800: 'card', w1600: 'hero' };
const QUALITY = 75;

function sizeOf(variant) {
  const v = ALIASES[variant] ?? variant;
  return WIDTHS[v] ?? WIDTHS.card;
}

// The path of a photo on our bucket ("/listings/..."), or null for anything else.
function ownPath(url) {
  if (typeof url !== 'string') return null;
  if (url.startsWith(`${R2_PUBLIC}/`)) return url.slice(R2_PUBLIC.length);
  if (url.startsWith(`${IMG_BASE}/`) && !url.startsWith(`${IMG_BASE}/cdn-cgi/`)) return url.slice(IMG_BASE.length);
  return null;
}

// The URL to load for `url` shown at `variant`. Already-resized and external URLs pass through.
export function imageVariant(url, variant = 'card') {
  const p = ownPath(url);
  if (!p) return url;
  return `${IMG_BASE}/cdn-cgi/image/width=${sizeOf(variant)},quality=${QUALITY},format=auto${p}`;
}

// Ordered sources for one photo: the resized copy first, then the r2.dev original if the
// resized copy fails. External photos have one source, themselves.
export function imageSources(url, variant = 'card') {
  if (!url || typeof url !== 'string') return [];
  const v = imageVariant(url, variant);
  if (v === url) return [url];
  const p = ownPath(url);
  return [v, `${R2_PUBLIC}${p}`];
}
