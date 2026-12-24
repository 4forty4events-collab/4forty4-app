// Instagram image intelligence: official accounts per venue, media candidates, a rights gate and a
// review queue, on the same discovery database (any region; nothing here is Algiers-specific).
//
// Stages are kept apart and never collapse into each other:
//   discovered -> matched (account tied to a venue) -> evaluated (visual + category fit)
//   -> rights_cleared (written permission from the account holder, or a licence) -> approved
//   (a person looked at it) -> published
//
// Access. No scraping: Instagram's terms forbid automated collection, and logged-out pages are
// walled. Accounts are discovered only from places that legitimately publish them (the business's
// own website, OpenStreetMap contact tags, Overture socials, the catalogue's contact field, Google
// listings as leads). Media is read only through Meta's Instagram Graph API "Business Discovery"
// endpoint, which needs an Instagram professional account linked to a Meta app (env IG_GRAPH_TOKEN
// and IG_BUSINESS_USER_ID). Without them, accounts stay at 'matched' with access 'unavailable'.
// Public visibility is not a licence: nothing is publishable until ig_permissions says 'granted'.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { tokens, stripDiacritics } from './normalize.mjs';
import { distinct, setPlaceWords } from './dataset.mjs';

const RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'tv', 'accounts', 'about', 'developer', 'legal', 'direct', 'instagram', 'share', 'sharer']);
export function handleOf(url) {
  const m = String(url ?? '').trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/([A-Za-z0-9._]{2,30})\/?(?:[?#].*)?$/i)
    ?? String(url ?? '').trim().match(/^@?([A-Za-z0-9._]{2,30})$/);
  if (!m) return null;
  const h = m[1].toLowerCase().replace(/\.+$/, '');
  return RESERVED.has(h) ? null : h;
}

// Does the handle carry the venue's own name? Handles run words together ("cafe_lamarsa",
// "lamarsadz"), so a distinctive name word counts when it appears inside the handle.
export function handleAgreement(handle, venueName) {
  const own = [...distinct(venueName)].map((w) => stripDiacritics(w).toLowerCase()).filter((w) => /^[a-z0-9]+$/.test(w));
  if (!own.length) return { score: 0, own: 0, hits: 0 };
  const h = handle.replace(/[._]/g, '');
  const hits = own.filter((w) => w.length >= 3 && h.includes(w)).length;
  return { score: hits / own.length, own: own.length, hits };
}

// Evidence -> one of the classes the product uses. Platform verification (the blue tick) is never
// claimed: it can only be read through the API.
export function classify(ev, agreement, sharedBy) {
  if (sharedBy > 3) return { status: agreement.score > 0 ? 'chain_account' : 'unrelated', confidence: agreement.score > 0 ? 0.3 : 0.1,
    why: agreement.score > 0 ? `one account for ${sharedBy} branches: photos may show another branch` : `the same handle is listed for ${sharedBy} different places (a web designer, a directory or a parent company)` };
  const site = ev.some((e) => e.source === 'own_website');
  const open = ev.some((e) => e.source === 'osm' || e.source === 'overture' || e.source === 'catalogue');
  const lead = ev.some((e) => e.source === 'google_listing');
  if (site && agreement.score > 0) return { status: 'official_unverified', confidence: 0.9, why: "linked from the business's own website, and the handle carries its name" };
  if (site) return { status: 'unconfirmed', confidence: 0.55, why: "linked from the business's own website, but the handle does not carry its name (could be a parent company or the site's designer)" };
  if (open && agreement.score >= 0.5) return { status: 'likely_official', confidence: 0.65, why: 'listed in open data for this place and the handle carries its name' };
  if ((open || lead) && agreement.score > 0) return { status: 'unconfirmed', confidence: 0.4, why: 'listed for this place, but only one weak source agrees' };
  return { status: 'unconfirmed', confidence: 0.2, why: 'listed for this place; the handle does not carry its name' };
}

export function ensureTables(db) {
  db.exec(`create table if not exists ig_accounts (handle text primary key, venue_id text, place_id text, venue_name text, category text,
      evidence text, status text, confidence real, why text, access text default 'unavailable', discovered_at text default (datetime('now')), checked_at text);
    create table if not exists ig_media (id text primary key, handle text, venue_id text, permalink text, media_url text, media_type text, taken_at text,
      caption text, width integer, height integer, visual_score real, category_fit real, identity_conf real, suitability real,
      stage text default 'discovered', rights text default 'not_cleared', review_note text, fetched_at text default (datetime('now')));
    create table if not exists ig_permissions (handle text primary key, status text default 'not_requested', requested_at text, answered_at text, evidence text, note text);`);
}

async function catalogueInstagram(log) {
  const env = Object.fromEntries(fs.readFileSync(path.resolve(DATA, '..', '..', '..', '.env'), 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
  const url = env.EXPO_PUBLIC_SUPABASE_URL, key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY; if (!url || !key) return [];
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${url}/rest/v1/venues?select=id,name,category,contact_instagram&contact_instagram=not.is.null&is_stub=eq.false&order=id`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } });
    if (!r.ok) { log(`instagram: catalogue read failed ${r.status}`); break; }
    const rows = await r.json(); out.push(...rows); if (rows.length < 1000) break;
  }
  return out;
}

// Gather accounts from every legitimate source and tie each to a catalogue venue where one exists.
export async function discoverAccounts(db, { log = console.log } = {}) {
  ensureTables(db);
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const venueByPlace = new Map(db.prepare('select venue_id, google_place_id, name, category from catalog').all().map((r) => [r.google_place_id, r]));
  const placeName = new Map(db.prepare('select place_id, name, category from places').all().map((r) => [r.place_id, r]));
  const found = new Map(); // handle -> { venue, place, ev: [] }
  const add = (h, target, ev) => {
    if (!h) return; const f = found.get(h) ?? { targets: new Map(), ev: [] };
    const key = target.venue_id ?? `place:${target.place_id}`;
    f.targets.set(key, target); f.ev.push({ ...ev, target: key }); found.set(h, f);
  };
  // 1. The business's own website links to the account (crawled earlier by the enrichment step).
  for (const e of db.prepare("select place_id, url, socials from enrichment where status = 'ok' and socials like '%instagram%'").all()) {
    const v = venueByPlace.get(e.place_id), p = placeName.get(e.place_id);
    for (const s of JSON.parse(e.socials ?? '[]')) add(handleOf(s), v ? { venue_id: v.venue_id, name: v.name, category: v.category, place_id: e.place_id } : { place_id: e.place_id, name: p?.name, category: p?.category }, { source: 'own_website', ref: e.url });
  }
  // 2. Google listings whose "website" is an Instagram profile: a lead, never proof on its own.
  for (const p of db.prepare("select place_id, name, category, website from places where website like '%instagram.com/%'").all()) {
    const v = venueByPlace.get(p.place_id);
    add(handleOf(p.website), v ? { venue_id: v.venue_id, name: v.name, category: v.category, place_id: p.place_id } : { place_id: p.place_id, name: p.name, category: p.category }, { source: 'google_listing', ref: p.place_id });
  }
  // 3. OpenStreetMap contact tags and Overture socials, through their links to places.
  for (const o of db.prepare("select l.place_id, o.osm_id, o.tags from osm_places o join links l on l.source = 'osm' and l.ref = o.osm_id where o.tags like '%instagram%'").all()) {
    const t = JSON.parse(o.tags ?? '{}'); const v = venueByPlace.get(o.place_id), p = placeName.get(o.place_id);
    add(handleOf(t['contact:instagram'] ?? t.instagram), v ? { venue_id: v.venue_id, name: v.name, category: v.category, place_id: o.place_id } : { place_id: o.place_id, name: p?.name, category: p?.category }, { source: 'osm', ref: o.osm_id });
  }
  for (const o of db.prepare("select l.place_id, o.id, o.socials from overture_places o join links l on l.source = 'overture' and l.ref = o.id where o.socials like '%instagram%'").all()) {
    const v = venueByPlace.get(o.place_id), p = placeName.get(o.place_id);
    for (const s of JSON.parse(o.socials ?? '[]')) add(handleOf(s), v ? { venue_id: v.venue_id, name: v.name, category: v.category, place_id: o.place_id } : { place_id: o.place_id, name: p?.name, category: p?.category }, { source: 'overture', ref: o.id });
  }
  // 1b. Catalogue venues' own websites (crawlCatalogueSites).
  try {
    const vmeta = new Map(db.prepare('select venue_id, name, category from catalog').all().map((r) => [r.venue_id, r]));
    for (const c of db.prepare("select venue_id, url, handles from ig_site_checks where handles != '[]'").all()) {
      const v = vmeta.get(c.venue_id); if (!v) continue;
      for (const h of JSON.parse(c.handles)) add(h, { venue_id: v.venue_id, name: v.name, category: v.category }, { source: c.url.includes('instagram.com') ? 'catalogue' : 'own_website', ref: c.url });
    }
  } catch { /* no site checks yet */ }
  // 4. The catalogue's own contact field.
  for (const v of await catalogueInstagram(log)) add(handleOf(v.contact_instagram), { venue_id: v.id, name: v.name, category: v.category }, { source: 'catalogue', ref: v.id });

  const up = db.prepare(`insert into ig_accounts(handle, venue_id, place_id, venue_name, category, evidence, status, confidence, why, checked_at)
    values (?,?,?,?,?,?,?,?,?,datetime('now')) on conflict(handle) do update set venue_id = excluded.venue_id, place_id = excluded.place_id, venue_name = excluded.venue_name,
    category = excluded.category, evidence = excluded.evidence, status = excluded.status, confidence = excluded.confidence, why = excluded.why, checked_at = excluded.checked_at`);
  const st = { handles: found.size, byStatus: {}, matchedToVenue: 0, placeOnly: 0 };
  for (const [h, f] of found) {
    const targets = [...f.targets.values()];
    // the venue with the strongest handle agreement owns the account
    const best = targets.map((t) => ({ t, a: handleAgreement(h, t.name ?? '') })).sort((x, y) => y.a.score - x.a.score)[0];
    const c = classify(f.ev.filter((e) => e.target === (best.t.venue_id ?? `place:${best.t.place_id}`)), best.a, targets.length);
    up.run(h, best.t.venue_id ?? null, best.t.place_id ?? null, best.t.name ?? null, best.t.category ?? null, JSON.stringify(f.ev), c.status, c.confidence, c.why);
    st.byStatus[c.status] = (st.byStatus[c.status] ?? 0) + 1;
    if (best.t.venue_id && c.status !== 'unrelated') st.matchedToVenue++; else if (c.status !== 'unrelated') st.placeOnly++;
  }
  log(`instagram discover: ${JSON.stringify(st)}`);
  return st;
}

// Media through the Graph API Business Discovery endpoint only. Returns null when no access is set up.
export async function fetchMedia(db, { log = console.log, limit = 25, statuses = ['official_unverified', 'likely_official'] } = {}) {
  ensureTables(db);
  const token = process.env.IG_GRAPH_TOKEN, me = process.env.IG_BUSINESS_USER_ID;
  if (!token || !me) {
    db.prepare(`update ig_accounts set access = 'unavailable' where status in (${statuses.map(() => '?').join(',')})`).run(...statuses);
    log('instagram media: no Graph API access configured (IG_GRAPH_TOKEN, IG_BUSINESS_USER_ID); nothing fetched, nothing scraped');
    return null;
  }
  const accounts = db.prepare(`select handle, venue_id from ig_accounts where venue_id is not null and status in (${statuses.map(() => '?').join(',')}) order by confidence desc`).all(...statuses);
  const ins = db.prepare(`insert or ignore into ig_media(id, handle, venue_id, permalink, media_url, media_type, taken_at, caption) values (?,?,?,?,?,?,?,?)`);
  const st = { accounts: 0, media: 0, notBusiness: 0, errors: 0 };
  for (const a of accounts) {
    const fields = `business_discovery.username(${a.handle}){username,name,media.limit(${limit}){id,media_type,media_url,permalink,timestamp,caption,children{media_type,media_url}}}`;
    const r = await fetch(`https://graph.facebook.com/v21.0/${me}?fields=${encodeURIComponent(fields)}&access_token=${token}`).catch(() => null);
    if (!r) { st.errors++; continue; }
    const j = await r.json();
    if (j.error) { if (j.error.code === 4 || j.error.code === 17 || j.error.code === 32) { log('instagram media: rate limited, stopping'); break; } st.notBusiness++; db.prepare("update ig_accounts set access = 'not_business_or_private' where handle = ?").run(a.handle); continue; }
    st.accounts++; db.prepare("update ig_accounts set access = 'graph_api' where handle = ?").run(a.handle);
    for (const m of j.business_discovery?.media?.data ?? []) {
      const items = m.media_type === 'CAROUSEL_ALBUM' ? (m.children?.data ?? []).filter((c) => c.media_type === 'IMAGE').map((c, i) => ({ ...c, id: `${m.id}_${i}` })) : m.media_type === 'IMAGE' ? [m] : [];
      for (const it of items) st.media += ins.run(it.id, a.handle, a.venue_id, m.permalink, it.media_url, 'IMAGE', m.timestamp, (m.caption ?? '').slice(0, 1000)).changes;
    }
    await new Promise((s) => setTimeout(s, 1500));
  }
  log(`instagram media: ${JSON.stringify(st)}`);
  return st;
}

// What a good photo of each kind of place shows, as caption/visual cues. Used to rank, never to approve.
export const CATEGORY_RUBRIC = {
  restaurant: { want: /plat|dish|food|cuisine|menu|table|salle|terrasse|terrace|interior|déco|ambiance|طبق|أكل|مطعم/i, avoid: /promo|offre|-\d+%|livraison|delivery|recrut|giveaway|concours/i },
  cafe: { want: /caf[eé]|coffee|latte|g[aâ]teau|cake|dessert|terrasse|interior|ambiance|قهوة|حلويات/i, avoid: /promo|offre|recrut|concours/i },
  hotel: { want: /chambre|room|suite|piscine|pool|lobby|r[ée]ception|vue|view|spa|restaurant|غرفة|مسبح/i, avoid: /promo|offre|recrut|mariage|wedding/i },
  nightlife: { want: /ambiance|lounge|dj|soir[ée]e|night|bar|interior|lights/i, avoid: /flyer|affiche|line ?up|tickets?|billet|r[ée]servation au|promo/i },
  culture: { want: /mus[ée]e|museum|exposition|exhibition|monument|architecture|galerie|gallery|متحف/i, avoid: /affiche|flyer|programme|horaires/i },
  outdoor: { want: /plage|beach|parc|park|jardin|garden|vue|view|nature|sunset|coucher/i, avoid: /promo|affiche/i },
  sports: { want: /terrain|court|salle|gym|piscine|pool|equipment|training|entraînement|match/i, avoid: /promo|offre|abonnement|tarif/i },
  wellness: { want: /spa|hammam|massage|soin|wellness|salle|pool|piscine/i, avoid: /promo|offre|-\d+%|tarif/i },
  entertainment: { want: /jeu|game|bowling|karting|cin[ée]ma|escape|attraction|fun|kids/i, avoid: /promo|affiche|tickets?/i },
  shopping: { want: /boutique|store|magasin|collection|vitrine|interior|rayons?/i, avoid: /promo|soldes|-\d+%|livraison/i },
  travel: { want: /voyage|trip|tour|excursion|destination|paysage/i, avoid: /visa|billet|prix|tarif|promo/i },
};
export function categoryFit(category, caption) {
  const r = CATEGORY_RUBRIC[category]; if (!r || !caption) return 0.5;
  return Math.max(0, Math.min(1, 0.5 + (r.want.test(caption) ? 0.3 : 0) - (r.avoid.test(caption) ? 0.4 : 0)));
}
// Suitability 0-100 for ranking. Rights are a separate gate (publishable()), never part of the score.
export function suitability({ visual = 0, fit = 0.5, identity = 0, width = 0, height = 0, takenAt = null }) {
  const res = Math.min(1, Math.min(width, height) / 1080);
  const ageYears = takenAt ? (Date.now() - Date.parse(takenAt)) / 3.15e10 : 3;
  const fresh = ageYears <= 1 ? 1 : ageYears <= 3 ? 0.7 : 0.4;
  return Math.round(visual * 0.4 + fit * 20 + identity * 20 + res * 12 + fresh * 8);
}
export function publishable(m, permission) {
  return m.stage === 'approved' && permission?.status === 'granted' && m.identity_conf >= 0.65;
}

// Stage counts plus an HTML review queue and permission-request drafts (never sent from here).
export function report(db, { log = console.log } = {}) {
  ensureTables(db);
  const acc = db.prepare('select status, count(*) n, sum(venue_id is not null) venues from ig_accounts group by 1').all();
  const media = db.prepare('select stage, rights, count(*) n from ig_media group by 1, 2').all();
  const perms = db.prepare('select status, count(*) n from ig_permissions group by 1').all();
  const noCover = db.prepare("select count(*) n from ig_accounts a join catalog k on k.venue_id = a.venue_id where k.has_cover = 0 and a.status in ('official_unverified','likely_official')").get().n;
  const out = path.join(DATA, 'review'); fs.mkdirSync(out, { recursive: true });
  const rows = db.prepare(`select a.handle, a.venue_name, a.category, a.status, a.confidence, a.why, a.access, k.has_cover from ig_accounts a left join catalog k on k.venue_id = a.venue_id
    where a.venue_id is not null and a.status != 'unrelated' order by k.has_cover, a.confidence desc`).all();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  fs.writeFileSync(path.join(out, 'instagram-queue.html'), `<!doctype html><meta charset="utf-8"><title>Instagram review queue</title>
<style>body{font:14px system-ui;margin:24px;color:#1b2a1f}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}th{background:#f3f1e7}.s{font-size:12px;color:#555}</style>
<h1>Instagram accounts matched to Purday venues</h1><p class="s">Stages: discovered → matched → evaluated → rights cleared → approved → published. No image is publishable without written permission recorded in ig_permissions.</p>
<table><tr><th>Venue</th><th>Category</th><th>Account</th><th>Identity</th><th>Why</th><th>Media access</th><th>Has cover</th><th>Recommended action</th></tr>
${rows.map((r) => `<tr><td>${esc(r.venue_name)}</td><td>${esc(r.category)}</td><td><a href="https://www.instagram.com/${esc(r.handle)}/">@${esc(r.handle)}</a></td><td>${esc(r.status)} (${r.confidence})</td><td class="s">${esc(r.why)}</td><td>${esc(r.access)}</td><td>${r.has_cover ? 'yes' : 'no'}</td><td class="s">${r.status === 'unconfirmed' ? 'confirm the account belongs to this venue' : r.has_cover ? 'optional: gallery photos' : 'ask the venue for permission to use 1-3 photos'}</td></tr>`).join('\n')}
</table>`);
  const reqs = db.prepare(`select a.handle, a.venue_name from ig_accounts a join catalog k on k.venue_id = a.venue_id left join ig_permissions p on p.handle = a.handle
    where k.has_cover = 0 and a.status in ('official_unverified','likely_official') and coalesce(p.status,'not_requested') = 'not_requested' order by a.confidence desc`).all();
  const csv = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  fs.writeFileSync(path.join(out, 'instagram-permission-requests.csv'), ['handle,venue,message_fr,message_en'].concat(reqs.map((r) => [r.handle, r.venue_name,
    `Bonjour ${r.venue_name}, nous présentons votre établissement sur Purday (guide des sorties à Alger). Nous autorisez-vous à utiliser 1 à 3 photos de votre compte, avec la mention de votre compte ? Merci !`,
    `Hello ${r.venue_name}, we feature your place on Purday (an Algiers going-out guide). May we use 1-3 photos from your account, credited to your account? Thank you!`].map(csv).join(','))).join('\n') + '\n');
  const st = { accounts: acc, media, permissions: perms, matchedVenuesWithoutCover: noCover, permissionDrafts: reqs.length };
  log(`instagram report: ${JSON.stringify(st)}`);
  return st;
}

// Catalogue venues' own websites (homepage only) for Instagram links the business publishes itself.
// Cached in ig_site_checks; run before discoverAccounts, which reads the results as 'own_website'.
export async function crawlCatalogueSites(db, { log = console.log, minutes = 9 } = {}) {
  ensureTables(db);
  db.exec("create table if not exists ig_site_checks (venue_id text primary key, url text, status text, handles text, checked_at text default (datetime('now')))");
  const until = Date.now() + minutes * 60e3;
  const env = Object.fromEntries(fs.readFileSync(path.resolve(DATA, '..', '..', '..', '.env'), 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
  const url = env.EXPO_PUBLIC_SUPABASE_URL, key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const venues = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${url}/rest/v1/venues?select=id,name,website&website=not.is.null&is_stub=eq.false&order=id`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } });
    const rows = r.ok ? await r.json() : []; venues.push(...rows); if (rows.length < 1000) break;
  }
  const done = new Set(db.prepare('select venue_id from ig_site_checks').all().map((r) => r.venue_id));
  const put = db.prepare('insert or replace into ig_site_checks(venue_id, url, status, handles) values (?,?,?,?)');
  const st = { sites: venues.length, checked: 0, withInstagram: 0 };
  for (const v of venues) {
    if (done.has(v.id) || !/^https?:\/\//i.test(v.website ?? '')) continue;
    if (Date.now() > until) { log('ig-sites: time limit, resumes next run'); break; }
    if (/instagram\.com/i.test(v.website)) { const h = handleOf(v.website); put.run(v.id, v.website, 'is_instagram', JSON.stringify(h ? [h] : [])); continue; }
    let html = null;
    try { const r = await fetch(v.website, { headers: { 'User-Agent': 'PurdayCatalogueBot/1.0 (destination catalogue; https://purday.app)' }, redirect: 'follow', signal: AbortSignal.timeout(15000) }); if (r.ok) html = (await r.text()).slice(0, 600000); } catch { /* down */ }
    const hs = html ? [...new Set([...html.matchAll(/https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]{2,30}\/?/gi)].map((m) => handleOf(m[0])).filter(Boolean))] : [];
    put.run(v.id, v.website, html ? 'ok' : 'unreachable', JSON.stringify(hs)); st.checked++; if (hs.length) st.withInstagram++;
    await new Promise((s) => setTimeout(s, 500));
  }
  log(`ig-sites: ${JSON.stringify(st)}`);
  return st;
}
