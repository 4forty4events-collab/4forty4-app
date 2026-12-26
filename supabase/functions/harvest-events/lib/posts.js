// Reading an organiser's public posts. Two ways in, one shape out:
//   graph   Meta's own Business Discovery API: the way meant for this. Needs the owner's Meta app
//           (IG_GRAPH_TOKEN, IG_BUSINESS_USER_ID). The only way the schedule may use.
//   apify   the scraping service Purday already has a key for. Only when an admin asks, because
//           it is paid per post after a free allowance, and it isn't Instagram's own service.
// Only public posts of a business profile: no sign-in, no private accounts, no comments or people.
export const HANDLE = /^[a-z0-9._]{1,30}$/;
const NOT_PROFILE = /^(p|reel|reels|explore|stories|tv|accounts|share|s|about|legal|directory|popular)$/;
// "https://www.instagram.com/timedouine.outdoor?igsh=..", "@name" or "name" -> name
export function handleOf(input) {
  const s = String(input ?? '').trim().toLowerCase(); const m = /instagram\.com\/([^/?#\s]+)/.exec(s); const h = (m ? m[1] : s.replace(/^@/, '')).replace(/\.+$/, '');
  return HANDLE.test(h) && !NOT_PROFILE.test(h) && (m || !/\.(com|dz|net|org|fr|io)$/.test(h)) ? h : null;
}
export function facebookOf(input) {
  const m = /(?:facebook|fb)\.com\/((?:profile\.php\?id=\d+)|(?:(?:pages|people)\/[^/?#\s]+\/\d+)|(?:p\/[^/?#\s]+)|[^/?#\s]+)/i.exec(String(input ?? '')); if (!m) return null;
  return /^(sharer|share|plugins|tr|dialog|events|groups|login|help|policies|watch|photo|hashtag|story|permalink|reel|marketplace)(\.php)?$/i.test(m[1]) ? null : `https://www.facebook.com/${m[1].replace(/\/$/, '')}`;
}
export const postUrl = (u) => { const m = /instagram\.com\/(?:[^/]+\/)?(p|reel|tv)\/([\w-]+)/i.exec(String(u ?? '')); if (m) return `https://www.instagram.com/${m[1].toLowerCase() === 'tv' ? 'p' : m[1].toLowerCase()}/${m[2]}/`; try { const x = new URL(String(u).trim()); return x.protocol === 'https:' ? x.href : null; } catch { return null; } };
const good = (p) => p.url && p.caption != null; const cut = (t) => String(t ?? '').slice(0, 6000);
export const fromGraph = (j) => (j?.business_discovery?.media?.data ?? []).map((m) => ({ url: postUrl(m.permalink), postedAt: m.timestamp ? new Date(m.timestamp).toISOString() : null, caption: cut(m.caption) })).filter(good);
export const fromApify = (list) => (Array.isArray(list) ? list : []).filter((i) => (i.shortCode ?? i.shortcode) || i.url).map((i) => ({ url: postUrl(i.url ?? `https://www.instagram.com/p/${i.shortCode ?? i.shortcode}/`), postedAt: i.timestamp ? new Date(i.timestamp).toISOString() : null, caption: cut(i.caption), owner: (i.ownerUsername ?? '').toLowerCase() || null })).filter(good);

const fail = (reason) => Object.assign(new Error(reason), { reason });
export const LIMIT = 12; // the latest posts: enough for any agency, and a few cents at most
export async function fetchPosts({ handle, since = null }, { graph = null, apify = null, fetch, timeout = 90_000 }) {
  if (!handle || !HANDLE.test(handle)) throw fail('no_profile'); let refused = null;
  if (graph?.token && graph?.me) {
    const fields = `business_discovery.username(${handle}){username,name,media.limit(${LIMIT}){permalink,timestamp,caption}}`;
    const r = await fetch(`https://graph.facebook.com/v21.0/${graph.me}?fields=${encodeURIComponent(fields)}`, { headers: { authorization: `Bearer ${graph.token}` }, signal: AbortSignal.timeout(20_000) }).catch(() => null); const j = await r?.json().catch(() => null);
    if (j?.business_discovery) return { via: 'graph', posts: fromGraph(j) };
    const code = j?.error?.code; if ([4, 17, 32, 613].includes(code)) throw fail('rate_limited'); if (code === 190) throw fail('access_expired');
    refused = r ? 'not_business' : 'unreachable'; if (!apify) throw fail(refused);
  }
  if (!apify) throw fail('no_access');
  const r = await fetch('https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apify}` }, signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({ directUrls: [`https://www.instagram.com/${handle}/`], resultsType: 'posts', resultsLimit: LIMIT, addParentData: false, ...(since ? { onlyPostsNewerThan: String(since).slice(0, 10) } : {}) }) }).catch(() => null);
  if (!r) throw fail('unreachable'); if (r.status === 402 || r.status === 403) throw fail('allowance_used'); if (r.status === 429) throw fail('rate_limited'); if (!r.ok) throw fail(`http_${r.status}`);
  const raw = await r.json().catch(() => null); if (!Array.isArray(raw)) throw fail('unreadable'); if (raw.some((x) => x?.error)) { const posts = fromApify(raw); if (!posts.length) throw fail(/not_found|private|restricted/.test(JSON.stringify(raw)) ? 'not_public' : 'no_posts'); }
  return { via: 'apify', posts: fromApify(raw).filter((p) => !p.owner || p.owner === handle).map(({ owner: _o, ...p }) => p) };
}
export const hashOf = (t) => { let h = 5381; const s = String(t ?? '').replace(/\s+/g, ' ').trim(); for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return `${s.length}-${h.toString(36)}`; };
// An agency that posts trips is looked at every other day; a quiet one weekly; a failing one backs off.
export function nextPosts({ failure = null, found = 0, fails = 0 }, now = Date.now()) { const d = failure ? (/no_profile|not_public|not_business/.test(failure) ? 30 : Math.min(14, 2 ** fails)) : found ? 2 : 7; return new Date(now + d * 864e5).toISOString(); }
