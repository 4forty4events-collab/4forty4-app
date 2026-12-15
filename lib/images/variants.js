// Picks the right size of a Purday R2 photo for where it is shown.
//
// Originals live at  <base>/listings/[google/]<uuid>.<ext>  and are never changed.
// Optimised copies   <base>/derivatives/<variant>/listings/[google/]<uuid>.webp
// exist only for the originals listed in derivativeIndex.js. For any other URL
// (not yet optimised, not on R2, external) the original is returned untouched, so
// nothing breaks when a photo has no derivative. Database URLs are not rewritten.
import { DERIVATIVES } from './derivativeIndex';

const R2_ORIGINAL = /^(https:\/\/[^/]+\.r2\.dev)\/(listings\/(?:google\/)?[0-9a-f-]{36})\.(jpg|jpeg|png|webp)$/i;

// 'w800'  cards, rows, thumbnails, avatars, map/radar previews
// 'w1600' detail galleries, hero images, full-width photos
export function imageVariant(url, variant = 'w800') {
  if (typeof url !== 'string') return url;
  const m = R2_ORIGINAL.exec(url);
  if (!m) return url;
  const [, base, stem, ext] = m;
  const key = `${stem}.${ext}`;
  if (!DERIVATIVES[variant]?.has(key)) return url;
  return `${base}/derivatives/${variant}/${stem}.webp`;
}

// Ordered sources for one image: the derivative first (when there is one), then the
// original as a fallback if the derivative ever fails to load.
export function imageSources(url, variant = 'w800') {
  const v = imageVariant(url, variant);
  return v && v !== url ? [v, url] : url ? [url] : [];
}
