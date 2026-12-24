// Venue enrichment engine: brings a live venue's own online information into its Purday listing.
// One ledger row per venue (venue_enrichment) tracks every stage, so runs resume and nothing is
// done twice:
//   account   official Instagram handle (from the business's own website; lib/instagram.mjs)
//   menu      discovered -> extracted -> published   (own website pages, PDFs; lib/menus.mjs)
//   images    discovered -> evaluated -> rights -> acquired -> published
// Category profiles say what a listing needs (a restaurant needs a menu and food photography, a
// hotel rooms and facilities, a sports venue its facility), so gaps are reported per category.
// Facts (menu items and prices, the official handle) are published with their source and date.
// Photos on a business's site or Instagram are the business's copyright: they are recorded with
// their source for review and permission, and published only when a licence or permission allows.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync, spawn } from 'node:child_process';
import { DATA } from './db.mjs';
import { tokensOf, pricedItems, lineItems, validMenu, menuLinks, jsonLdMenu } from './menus.mjs';
import { codeFrom as restolinkCode, fetchMenu as restolinkMenu, itemsOf as restolinkItems } from './restolink.mjs';

const UA = 'PurdayCatalogueBot/1.0 (venue enrichment; https://purday.app)';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const DIR = path.join(DATA, 'enrich');
const ROOT = path.resolve(DATA, '..', '..', '..');

export const PROFILES = {
  restaurant: { menu: true, photos: ['food', 'interior', 'exterior'] },
  cafe: { menu: true, photos: ['drinks', 'food', 'interior'] },
  nightlife: { menu: true, photos: ['interior', 'ambience'] },
  hotel: { menu: true, photos: ['rooms', 'facilities', 'exterior'] }, // dining outlets: restaurant, buffet, bar, room service
  sports: { menu: false, photos: ['facility', 'activity'] },
  wellness: { menu: false, photos: ['facility', 'treatment rooms'] },
  entertainment: { menu: false, photos: ['activity', 'facility'] },
  outdoor: { menu: false, photos: ['landscape', 'facilities'] },
  culture: { menu: false, photos: ['exterior', 'interior'] },
  tourism: { menu: false, photos: ['exterior', 'views'] },
  travel: { menu: false, photos: ['office', 'trips'] },
  shopping: { menu: false, photos: ['storefront', 'interior'] },
};

export function ensureTables(db) {
  db.exec(`create table if not exists venue_enrichment (
    venue_id text primary key, name text, category text, website text,
    account_status text, account_handle text,
    menu_status text, menu_source text, menu_items integer, menu_published_at text,
    images_discovered integer default 0, images_evaluated integer default 0, images_cleared integer default 0,
    images_acquired integer default 0, gallery_published integer default 0,
    sources text, gaps text, last_run text, note text);
  create table if not exists menu_extractions (venue_id text, source_url text, method text, items text, extracted_at text,
    primary key (venue_id, source_url));
  create table if not exists image_finds (venue_id text, url text, page text, origin text, width integer, height integer,
    rights text, status text, found_at text, primary key (venue_id, url));`);
}

// The live catalogue (venues + what they already have), read from production.
export function loadCatalogue({ refresh = false } = {}) {
  fs.mkdirSync(DIR, { recursive: true });
  const f = path.join(DIR, 'catalogue.json');
  if (!refresh && fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 6 * 3600e3) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const sql = path.join(DIR, 'catalogue.sql');
  fs.writeFileSync(sql, `select id, name, category, website, google_place_id, menu is not null as has_menu, menu_status, menu_url,
    contact_instagram, cover_image_url is not null as has_cover, coalesce(array_length(image_urls, 1), 0) as photos
    from public.venues where market = 'DZ' and not is_stub;`);
  const out = execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['supabase', 'db', 'query', '--linked', '-o', 'json', '-f', path.relative(ROOT, sql).split(path.sep).join('/')], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64e6, shell: process.platform === 'win32' });
  const rows = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)).rows;
  fs.writeFileSync(f, JSON.stringify(rows));
  return rows;
}

async function fetchText(url, ms = 20000) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/pdf,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    const type = r.headers.get('content-type') ?? '';
    if (/pdf/i.test(type) || /\.pdf(\?|$)/i.test(url)) return { pdf: Buffer.from(await r.arrayBuffer()), url: r.url };
    return { html: (await r.text()).slice(0, 2e6), url: r.url };
  } catch { return null; }
}

// A page as a visitor's browser shows it (JavaScript apps render their menus client-side).
export function render(url) {
  const prof = path.join(DIR, 'chrome', crypto.randomBytes(6).toString('hex'));
  return new Promise((resolve) => {
    const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${prof}`, '--window-size=1400,4000', '--virtual-time-budget=25000', '--dump-dom', url], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    const kill = setTimeout(() => ch.kill(), 60000);
    ch.stdout.setEncoding('utf8'); ch.stdout.on('data', (d) => { if (out.length < 32e6) out += d; });
    ch.on('close', () => { clearTimeout(kill); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* held briefly */ } }, 2000); resolve(out.length > 500 ? out : null); });
    ch.on('error', () => { clearTimeout(kill); resolve(null); });
  });
}

function pdfText(buf) {
  const f = path.join(DIR, 'pdf', crypto.createHash('sha1').update(buf).digest('hex') + '.pdf');
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf);
  const r = spawnSync('python', ['-P', path.join(ROOT, 'tools', 'discovery', 'scripts', 'pdf_text.py'), f], { encoding: 'utf8', timeout: 60000, maxBuffer: 16e6 });
  return r.status === 0 ? r.stdout : '';
}

function siteImages(html, base) {
  const out = new Map();
  const add = (u, origin, w, h) => { try { const href = new URL(u, base).href; if (/\.(svg|gif)(\?|$)|logo|icon|favicon|sprite|placeholder|avatar|flag/i.test(href)) return; if (!out.has(href)) out.set(href, { url: href, origin, width: w ?? null, height: h ?? null }); } catch { /* bad url */ } };
  for (const m of String(html).matchAll(/<a\b[^>]*href=["']([^"']+\.(?:jpe?g|png|webp))["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) if (/menu|carte|tarif/i.test(m[1] + m[2])) add(m[1], 'menu_image');
  const og = String(html).match(/property=["']og:image["'][^>]*content=["']([^"']+)/i)?.[1]; if (og) add(og, 'og:image');
  for (const m of String(html).matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0]; const src = tag.match(/\s(?:data-src|src)=["']([^"']+)/i)?.[1]; if (!src || src.startsWith('data:')) continue;
    const w = Number(tag.match(/\swidth=["']?(\d+)/i)?.[1] ?? 0) || null, h = Number(tag.match(/\sheight=["']?(\d+)/i)?.[1] ?? 0) || null;
    const alt = tag.match(/\salt=["']([^"']*)/i)?.[1] ?? '';
    const isMenu = /menu|carte|tarif|prix|price|المنيو|قائمة/i.test(`${src} ${alt}`);
    if (!isMenu && ((w && w < 400) || (h && h < 300))) continue;
    add(src, isMenu ? 'menu_image' : 'img', w, h);
  }
  return [...out.values()].slice(0, 40);
}

async function page(url) {
  let got = await fetchText(url);
  if (got?.pdf) return { url: got.url, pdf: true, text: pdfText(got.pdf) };
  let html = got?.html ?? null;
  const thin = !html || tokensOf(html).length < 40 || /enable JavaScript|<div id="(root|app|__next)"><\/div>/i.test(html);
  if (thin) { const r = await render(url); if (r) html = r; }
  return html ? { url: got?.url ?? url, html } : null;
}

// One venue: discover and extract its menu from its own site; record the photos the site publishes.
export async function enrichVenue(db, v, { domainUse }) {
  const prof = PROFILES[v.category] ?? { menu: false, photos: [] };
  const sources = []; const gaps = [];
  const now = new Date().toISOString();
  let menu = null; let menuSrc = null; let imgs = [];
  // a menu platform the business uses (Restolink) is read from its structured menu, not the page
  for (const u of [v.website, ...(v.extra_urls ?? [])]) {
    const code = restolinkCode(u); if (!code || menu) continue;
    const j = await restolinkMenu(code).catch(() => null); const items = j ? restolinkItems(j) : [];
    if (items.length >= 5) { menu = items; menuSrc = `https://app.restolink.net/m/${code}`; sources.push({ kind: 'restolink', url: menuSrc });
      db.prepare('insert or replace into menu_extractions values (?, ?, ?, ?, ?)').run(v.id, menuSrc, 'restolink_json', JSON.stringify(items), now); }
  }
  const pages = [v.website, ...(v.extra_urls ?? [])].filter((u) => u && !restolinkCode(u));
  if (pages.length || v.extra_urls) {
    const home = pages.length ? await page(pages[0]) : null;
    if (!home) { if (pages.length) gaps.push('website did not answer'); }
    else {
      sources.push({ kind: 'website', url: home.url });
      if (home.html) imgs = siteImages(home.html, home.url);
      if (prof.menu) {
        const tried = new Set();
        const consider = (p) => {
          // a schema.org Menu the site publishes is the business's own structure: preferred over reading the text
          const ld = p.html ? jsonLdMenu(p.html) : [];
          const items = ld.length >= 5 ? ld : validMenu(p.pdf ? lineItems(p.text) : pricedItems(tokensOf(p.html)));
          const method = ld.length >= 5 ? 'jsonld' : p.pdf ? 'pdf_text' : 'rendered_page';
          if (items || !db.prepare("select 1 from menu_extractions where venue_id = ? and source_url = ? and items <> '[]'").get(v.id, p.url)) db.prepare('insert or replace into menu_extractions values (?, ?, ?, ?, ?)').run(v.id, p.url, method, JSON.stringify(items ?? []), now);
          if (items && (!menu || items.length > menu.length)) { menu = items; menuSrc = p.url; }
        };
        consider(home); tried.add(home.url);
        const linkPages = [...pages.slice(1), ...menuLinks(home.html ?? '', home.url)];
        for (const m of String(home.html ?? '').matchAll(/https?:\/\/(?:app|m)\.restolink\.net\/(?:i|m\/)?[A-Za-z0-9_\/-]+/g)) linkPages.push(m[0]);
        for (const link of linkPages) {
          if (tried.has(link)) continue; tried.add(link);
          const rc = restolinkCode(link) ?? (link.match(/m\.restolink\.net\/([A-Za-z0-9_-]+)/) ?? [])[1];
          if (rc) { const j = await restolinkMenu(rc).catch(() => null); const items = j ? restolinkItems(j) : [];
            if (items.length >= 5 && (!menu || items.length > menu.length)) { menu = items; menuSrc = `https://app.restolink.net/m/${rc}`; sources.push({ kind: 'restolink', url: menuSrc });
              db.prepare('insert or replace into menu_extractions values (?, ?, ?, ?, ?)').run(v.id, menuSrc, 'restolink_json', JSON.stringify(items), now); }
            continue; }
          const p = await page(link); if (!p) continue;
          sources.push({ kind: p.pdf ? 'menu_pdf' : 'menu_page', url: p.url });
          consider(p);
          if (p.html) for (const im of siteImages(p.html, p.url)) if (!imgs.some((x) => x.url === im.url)) imgs.push(im);
        }
      }
    }
  } else gaps.push('no website on the listing');
  const chainSite = (() => { try { return (domainUse.get(new URL(v.website).hostname.replace(/^www\./, '')) ?? 0) > 1; } catch { return false; } })();
  if (prof.menu && !menu) { // a page that failed to render this time does not erase an earlier reading
    let prev = db.prepare("select source_url, items from menu_extractions where venue_id = ? and items <> '[]' order by length(items) desc limit 1").get(v.id);
    if (!prev && chainSite) { // a branch on a chain's shared site: the site's menu as another branch read it
      prev = db.prepare("select x.source_url, x.items, x.method, x.extracted_at from menu_extractions x join venue_enrichment e on e.venue_id = x.venue_id where e.website = ? and x.items <> '[]' order by length(x.items) desc limit 1").get(v.website);
      if (prev) db.prepare('insert or replace into menu_extractions values (?, ?, ?, ?, ?)').run(v.id, prev.source_url, prev.method, prev.items, prev.extracted_at);
    }
    if (prev) { menu = JSON.parse(prev.items); menuSrc = prev.source_url; }
  }
  if (prof.menu && !menu && !v.has_menu) gaps.push('no menu published on the business\'s website');
  for (const im of imgs) db.prepare('insert or ignore into image_finds values (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(v.id, im.url, v.website, im.origin, im.width, im.height, 'business_copyright_not_cleared', 'discovered', now);
  if (!v.has_cover) gaps.push('no cover photo');
  if (v.photos < 3) gaps.push(`gallery needs ${prof.photos.join(', ') || 'photos'} (has ${v.photos})`);
  const dom = (() => { try { return new URL(v.website).hostname.replace(/^www\./, ''); } catch { return null; } })();
  const chain = dom && (domainUse.get(dom) ?? 0) > 1;
  db.prepare(`insert into venue_enrichment (venue_id, name, category, website, menu_status, menu_source, menu_items, images_discovered, sources, gaps, last_run, note)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict (venue_id) do update set name = excluded.name, category = excluded.category, website = excluded.website,
      menu_status = case when venue_enrichment.menu_status = 'published' and excluded.menu_status = 'extracted' then 'published' else excluded.menu_status end,
      menu_source = excluded.menu_source, menu_items = excluded.menu_items, images_discovered = excluded.images_discovered,
      sources = excluded.sources, gaps = excluded.gaps, last_run = excluded.last_run, note = excluded.note`)
    .run(v.id, v.name, v.category, v.website, menu ? 'extracted' : prof.menu ? (v.has_menu ? 'already_present' : 'not_found') : 'not_applicable', menuSrc, menu?.length ?? 0,
      imgs.length, JSON.stringify(sources), JSON.stringify(gaps), now, chain ? `website shared by ${domainUse.get(dom)} venues: a chain menu applies only where the site states it is the same for every branch` : null);
  return { menu, menuSrc, images: imgs.length, gaps };
}

export async function runEnrichment(db, { log = console.log, minutes = 9, refresh = false, only = null, concurrency = 3, redo = false } = {}) {
  ensureTables(db);
  const until = Date.now() + minutes * 60e3;
  const cat = loadCatalogue({ refresh });
  const domainUse = new Map();
  for (const v of cat) { try { const d = new URL(v.website).hostname.replace(/^www\./, ''); domainUse.set(d, (domainUse.get(d) ?? 0) + 1); } catch { /* none */ } }
  // links a listing carries (leads): menu platforms and link pages are read as extra sources
  const lead = new Map(db.prepare('select place_id, website from places where website is not null').all().map((r) => [r.place_id, r.website]));
  for (const v of cat) { const u = lead.get(v.google_place_id); if (u && u !== v.website && /restolink|fastmenu|tablaqr|nordqr|koolngo|bornedz|qrplanet|qrd\.by|menu|linktr\.ee|taplink|link\.me|carrd\.co|netlify\.app|vercel\.app/i.test(u)) v.extra_urls = [u]; }
  const done = new Set(db.prepare('select venue_id from venue_enrichment where last_run is not null').all().map((r) => r.venue_id));
  const todo = cat.filter((v) => (v.website || v.extra_urls) && (only ? only.includes(v.id) : redo ? true : !done.has(v.id)))
    .sort((a, b) => (PROFILES[b.category]?.menu ? 1 : 0) - (PROFILES[a.category]?.menu ? 1 : 0));
  const st = { todo: todo.length, processed: 0, menus: 0, menuItems: 0, images: 0 };
  // a few venues at a time (each is a handful of page loads); the memory gate pauses when RAM is short
  const { freeMb } = await import('./resources.mjs');
  const queue = [...todo];
  const worker = async () => {
    while (queue.length && Date.now() < until) {
      if (freeMb() < 1100) { await new Promise((r) => setTimeout(r, 15000)); continue; }
      const v = queue.shift();
      try {
        const r = await enrichVenue(db, v, { domainUse });
        st.processed++; if (r.menu) { st.menus++; st.menuItems += r.menu.length; } st.images += r.images;
      } catch (e) { st.errors = (st.errors ?? 0) + 1; log(`enrich: ${v.name}: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  st.remaining = todo.length - st.processed;
  log(`enrich: ${JSON.stringify(st)}`);
  return st;
}

// Publish extracted menus (never over a hand-entered one) with provenance, plus official Instagram handles.
export function publishSql(db) {
  const cat = new Map(loadCatalogue().map((v) => [v.id, v]));
  const rows = db.prepare("select e.venue_id, e.menu_source, x.items, x.extracted_at, e.note from venue_enrichment e join menu_extractions x on x.venue_id = e.venue_id and x.source_url = e.menu_source where e.menu_status = 'extracted'").all()
    .filter((r) => { const v = cat.get(r.venue_id); return v && !v.has_menu && v.menu_status !== 'manual'; });
  const q = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
  // a menu is published only after a person has read it against its page (data/enrich/menu_review.json)
  const rf = path.join(DIR, 'menu_review.json');
  const review = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, 'utf8')) : {};
  rows.splice(0, rows.length, ...rows.filter((r) => review[r.menu_source]?.decision === 'approved'));
  const stamp = (r) => { const rv = review[r.menu_source]; return JSON.stringify(JSON.parse(r.items)
    .map((it) => ({ ...it, ...((rv.fix ?? {})[it.name] ?? {}) })) // a reviewer's correction of a mis-paired line, as read on the page
    .filter((it) => !(rv.drop ?? []).includes(it.name))
    .map(({ description, ...it }) => ({ ...it, ...(description ? { description } : {}), section: rv.noSections ? null : it.section, currency: 'DZD', source: r.menu_source, retrieved: r.extracted_at.slice(0, 10) }))); };
  const lic = (r) => r.note ? 'facts from the brand\'s own online menu, shared by its branches; prices may differ by branch and may have changed' : 'facts (items and prices) from the business\'s own published menu; prices may have changed';
  const menuVals = rows.map((r) => `(${q(r.venue_id)}::uuid, ${q(stamp(r))}::jsonb, ${q(r.menu_source)}, ${q(r.extracted_at)}::timestamptz, ${q(lic(r))})`);
  const ig = db.prepare("select a.venue_id, a.handle, a.evidence from ig_accounts a where a.status = 'official_unverified' and a.venue_id is not null").all()
    .filter((r) => { const v = cat.get(r.venue_id); return v && !v.contact_instagram; });
  // a site's footer often links its web agency: the handle must share a distinctive word with the venue's name or domain
  const words = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(restaurant|resto|cafe|coffee|hotel|alger|algiers|algerie|algeria|https?|www|com|official|the|les|club|centre|center|travel|voyage|voyages|agence)$/.test(w));
  const own = (r) => { const v = cat.get(r.venue_id); const h = r.handle.toLowerCase().replace(/[._]/g, ''); return [...words(v.name), ...words((() => { try { return new URL(v.website).hostname.replace(/^www\./, '').split('.')[0]; } catch { return ''; } })())].some((w) => h.includes(w)); };
  ig.splice(0, ig.length, ...ig.filter(own));
  const n = new Map(); for (const r of ig) n.set(r.venue_id, (n.get(r.venue_id) ?? 0) + 1);
  const byVenue = new Map(); for (const r of ig) if (n.get(r.venue_id) === 1) byVenue.set(r.venue_id, r); // two official handles = ambiguous: left for review
  const igVals = [...byVenue.values()].map((r) => `(${q(r.venue_id)}::uuid, ${q(r.handle)}, ${q((JSON.parse(r.evidence || '[]').find((e) => e.source === 'own_website') ?? {}).ref ?? 'the business\'s own website')})`);
  const sql = `begin;
${menuVals.length ? `with m(id, items, src, at, lic) as (values ${menuVals.join(',\n')}),
u as (update public.venues v set menu = m.items, menu_url = coalesce(v.menu_url, m.src), menu_status = 'scraped'
      from m where v.id = m.id and v.menu is null and coalesce(v.menu_status, '') <> 'manual' returning v.id, m.src, m.at, m.lic)
insert into public.venue_attributions (venue_id, field, source, source_ref, licence, retrieved_at)
select id, 'menu', 'website', src, lic, at from u
on conflict (venue_id, field) do update set source_ref = excluded.source_ref, licence = excluded.licence, retrieved_at = excluded.retrieved_at;` : ''}
${igVals.length ? `with g(id, handle, ref) as (values ${igVals.join(',\n')}),
u as (update public.venues v set contact_instagram = g.handle from g where v.id = g.id and v.contact_instagram is null returning v.id, g.ref)
insert into public.venue_attributions (venue_id, field, source, source_ref, licence, retrieved_at)
select id, 'instagram', 'website', ref || ' (the business''s own website links this account)', null, now() from u
on conflict (venue_id, field) do nothing;` : ''}
commit;`;
  return { sql, menus: rows.length, handles: igVals.length, ids: rows.map((r) => r.venue_id) };
}
