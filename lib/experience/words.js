// A reason in words. Each is a fact we hold; the rating is said with how many gave it.
import { clockAt } from '../moment/moment';
import { cityAt } from '../places/cities';
export function reasonText(r, p, t, { language, km = null, sunset = null } = {}) {
  const n = (x, d = 0) => Number(x).toLocaleString(language, { maximumFractionDigits: d });
  if (r.k === 'well_rated') return t('xp.r_well_rated', { r: n(p.rating, 1), n: n(p.reviewCount) });
  if (r.k === 'little_known') return t('xp.r_little_known', { r: n(p.rating, 1), n: n(p.reviewCount) });
  if (r.k === 'trip') return t('xp.r_trip', { n: n(km ?? 0) });
  if (r.k === 'sunset') return t('xp.r_sunset', { time: clockAt(new Date(2000, 0, 1), sunset) });
  return t(`xp.r_${r.k}`);
}
// The town, by where the place stands: some rows far from Algiers carry an Algiers district.
export function townOf(p, t) { const c = p.latitude != null && p.kind !== 'event' ? cityAt(p.latitude, p.longitude)?.key : null; return c && c !== 'algiers' ? t(`city.${c}`) : p.city ?? p.venueName ?? null; }
export function reasonLine(row, t, o = {}) { return (row.reasons ?? []).slice(0, o.max ?? 2).map((r) => reasonText(r, row.item, t, { ...o, km: row.km })).join(' · '); }
