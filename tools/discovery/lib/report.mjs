// Coverage report: measured counts from the local database, plus clearly labelled estimates.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { groupOf, GROUPS } from './categories.mjs';
import { LOCATED } from './quality.mjs';
import { inGeometry } from './geo.mjs';

const dirSize = (d) => { let n = 0; if (!fs.existsSync(d)) return 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size; } return n; };
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const mb = (b) => `${(b / 1e6).toFixed(1)} MB`;

export async function report(db, regionId = 'algiers', log = console.log) {
  const q = (s, ...a) => db.prepare(s).all(...a); const one = (s, ...a) => db.prepare(s).get(...a);
  const R = {};
  R.generated = new Date().toISOString(); R.region = regionId;
  R.grid = one(`select count(*) cells, sum(level=0) base, sum(level>0) split from cells where region_id = ?`, regionId);
  R.jobs = q(`select j.status, count(*) n from jobs j join cells c on c.id = j.cell_id where c.region_id = ? group by 1`, regionId);
  const jt = one(`select count(*) total, sum(status='done') done, sum(capped) capped, avg(case when status='done' then duration_ms end) ms, sum(case when status='done' then results end) results from jobs j join cells c on c.id = j.cell_id where c.region_id = ?`, regionId);
  R.jobTotals = jt;
  R.byCategory = q(`select k.category, count(*) jobs, sum(j.status='done') done, sum(coalesce(j.results,0)) results, sum(coalesce(j.new_places,0)) new_places
    from jobs j join keywords k on k.id = j.keyword_id join cells c on c.id = j.cell_id where c.region_id = ? group by 1 order by 1`, regionId);
  R.byKeyword = q(`select k.term, k.priority, sum(j.status='done') done, count(*) jobs, sum(coalesce(j.results,0)) results, sum(coalesce(j.new_places,0)) new_places
    from jobs j join keywords k on k.id = j.keyword_id join cells c on c.id = j.cell_id where c.region_id = ? group by 1 order by k.priority, 1`, regionId);
  const P = q(`select p.*, m.verdict, m.method from places p left join matches m using(place_id) where p.region_id = ?`, regionId);
  R.places = { total: P.length };
  const count = (f) => P.filter(f).length;
  R.coords = {}; for (const p of P) R.coords[p.coord_flag] = (R.coords[p.coord_flag] ?? 0) + 1;
  R.searchCentre = P.filter((p) => p.coord_flag === 'search_centre').slice(0, 20).map((p) => ({ name: p.name, note: p.coord_note }));
  R.groups = Object.fromEntries(GROUPS.map((g) => [g, count((p) => groupOf(p.category) === g)]));
  R.topCategories = q(`select category, count(*) n from places where region_id = ? group by 1 order by 2 desc limit 30`, regionId);
  R.catalogue = { duplicate: count((p) => p.verdict === 'duplicate'), possible: count((p) => p.verdict === 'possible'), new: count((p) => p.verdict === 'new'), unmatched: count((p) => !p.verdict) };
  const cat = one('select count(*) n from catalog').n;
  R.catalogue.catalogueSize = cat;
  R.catalogue.catalogueRefound = one("select count(distinct venue_id) n from matches where verdict = 'duplicate'").n;
  R.catalogue.notYetRefound = q(`select category, count(*) n from catalog where venue_id not in (select venue_id from matches where verdict='duplicate' and venue_id is not null) group by 1 order by 2 desc`);
  R.catalogue.internalDuplicatePairs = one('select count(*) n from internal_dupes').n;
  const located = P.filter((p) => LOCATED.has(p.coord_flag));
  R.completeness = {
    base: P.length,
    phone: count((p) => p.phone), website_any: count((p) => p.website), website_own: count((p) => p.website_kind === 'website'),
    website_social: count((p) => p.website && p.website_kind !== 'website'),
    hours: count((p) => p.hours && p.hours !== '{}' && p.hours !== 'null'), rating: count((p) => p.rating), reviews_10plus: count((p) => (p.review_count ?? 0) >= 10),
    description: count((p) => p.description), price_range: count((p) => p.price_range), thumbnail: count((p) => p.thumbnail), located: located.length,
  };
  const agencies = P.filter((p) => groupOf(p.category) === 'agency');
  const enr = q(`select e.*, p.category from enrichment e join places p using(place_id) where p.region_id = ?`, regionId);
  const enrOf = (ids) => enr.filter((e) => ids.has(e.place_id));
  const agIds = new Set(agencies.map((a) => a.place_id));
  const offers = q(`select o.*, p.name from agency_offers o join places p using(place_id) where p.region_id = ?`, regionId);
  R.agencies = {
    google: agencies.length, withPhone: agencies.filter((a) => a.phone).length, withOwnWebsite: agencies.filter((a) => a.website_kind === 'website').length,
    withSocialOnly: agencies.filter((a) => a.website && a.website_kind !== 'website').length,
    sitesRead: enrOf(agIds).filter((e) => e.status === 'ok').length, sitesFailed: enrOf(agIds).filter((e) => !['ok', 'link_only', 'dead_domain'].includes(e.status)).length, deadDomains: enrOf(agIds).filter((e) => e.status === 'dead_domain').length,
    staleOffers: offers.filter((o) => o.kind === 'possibly_stale').length, dynamicPrices: offers.filter((o) => o.kind === 'dynamic_price').length,
    emailsFound: enrOf(agIds).reduce((n, e) => n + JSON.parse(e.emails || '[]').length, 0),
    agenciesWithOffers: new Set(offers.filter((o) => o.kind === 'published').map((o) => o.place_id)).size,
    publishedOffers: offers.filter((o) => o.kind === 'published').length,
    destinations: Object.entries(offers.filter((o) => o.destination && o.kind === 'published').reduce((m, o) => { const k = o.destination; const v = m[k] ?? { n: 0, min: Infinity, max: 0, agencies: new Set() }; v.n++; if (o.currency === 'DZD') { v.min = Math.min(v.min, o.price_value); v.max = Math.max(v.max, o.price_value); } v.agencies.add(o.name); m[k] = v; return m; }, {}))
      .map(([d, v]) => ({ destination: d, offers: v.n, agencies: v.agencies.size, dzd_from: Number.isFinite(v.min) ? v.min : null, dzd_to: v.max || null })).sort((a, b) => b.offers - a.offers).slice(0, 25),
    overtureTravel: one(`select count(*) n, sum(confidence >= 0.7) conf, sum(websites != '[]') web, sum(phones != '[]') ph from overture_places where region_id = ? and category in ('travel_agency','travel_service','tour_operator')`, regionId),
    overtureOnly: (() => {
      const e = q(`select status, emails from enrichment where place_id like 'ovt:%'`);
      const o = q(`select place_id, kind from agency_offers where place_id like 'ovt:%'`);
      return { sitesTried: e.length, sitesRead: e.filter((x) => x.status === 'ok').length, withEmail: e.filter((x) => JSON.parse(x.emails || '[]').length).length,
        agenciesWithOffers: new Set(o.filter((x) => x.kind === 'published').map((x) => x.place_id)).size, publishedOffers: o.filter((x) => x.kind === 'published').length };
    })(),
    osmTravel: one(`select count(*) n from osm_places where region_id = ? and category in ('travel_agent','travel_agency')`, regionId).n,
  };
  R.enrichment = {
    tried: enr.length, ok: enr.filter((e) => e.status === 'ok').length, rendered: enr.filter((e) => e.kind === 'website_rendered').length,
    socialLinkOnly: enr.filter((e) => e.status === 'link_only').length, deadDomain: enr.filter((e) => e.status === 'dead_domain').length,
    robotsDisallow: enr.filter((e) => e.status === 'robots_disallow').length, failed: enr.filter((e) => !['ok', 'link_only', 'dead_domain', 'robots_disallow'].includes(e.status)).length,
    withEmail: enr.filter((e) => JSON.parse(e.emails || '[]').length).length, withPhone: enr.filter((e) => JSON.parse(e.phones || '[]').length).length,
    withSocial: enr.filter((e) => JSON.parse(e.socials || '[]').length).length, withMenuLink: enr.filter((e) => JSON.parse(e.menu_links || '[]').length).length,
    withPdf: enr.filter((e) => JSON.parse(e.pdf_links || '[]').length).length, withPrices: enr.filter((e) => JSON.parse(e.price_mentions || '[]').length).length,
    withHoursInStructuredData: enr.filter((e) => /openingHours/.test(e.jsonld || '')).length,
  };
  R.supplementary = {
    overture: one(`select count(*) n, sum(confidence >= 0.7) conf70 from overture_places where region_id = ?`, regionId),
    overtureLinked: one(`select count(distinct l.ref) n from links l join overture_places o on o.id = l.ref where l.source = 'overture' and o.region_id = ?`, regionId).n,
    overtureUnlinkedConfident: q(`select coalesce(category,'(none)') category, count(*) n from overture_places o where region_id = ? and confidence >= 0.7 and not exists (select 1 from links l where l.source='overture' and l.ref=o.id) group by 1 order by 2 desc limit 20`, regionId),
    osm: one(`select count(*) n from osm_places where region_id = ?`, regionId).n,
    osmLinked: one(`select count(distinct l.ref) n from links l join osm_places o on o.osm_id = l.ref where l.source = 'osm' and o.region_id = ?`, regionId).n,
  };
  // independent (non-Google) evidence per place: what could be cleared for publication later
  R.clearance = one(`select count(distinct place_id) n from sources s where source in ('overture','osm','website') and place_id in (select place_id from places where region_id = ?)`, regionId);
  R.communes = q(`select c.name commune,
      (select count(*) from cells x where x.region_id = c.region_id and x.commune = c.name and x.level = 0) cells,
      (select count(*) from places p where p.region_id = c.region_id and p.commune = c.name) places,
      (select count(*) from jobs j join cells x on x.id = j.cell_id where x.region_id = c.region_id and x.commune = c.name and j.status = 'done') jobs_done,
      (select count(*) from jobs j join cells x on x.id = j.cell_id where x.region_id = c.region_id and x.commune = c.name) jobs
    from communes c where c.region_id = ? order by places desc`, regionId);
  R.emptyCells = q(`select c.id, round(c.lat,4) lat, round(c.lng,4) lng, c.commune, count(*) done_jobs from cells c join jobs j on j.cell_id = c.id
    where c.region_id = ? and j.status = 'done' group by c.id having sum(j.results) = 0 and count(*) >= 5`, regionId);
  // Catalogue venues whose coordinates sit on a Google placeholder point (shown at a fake spot today).
  const phPts = q(`select distinct lat, lng from places where region_id = ? and coord_flag = 'placeholder_point'`, regionId);
  R.cataloguePlaceholders = q('select venue_id, name, category, lat, lng from catalog where lat is not null')
    .filter((v) => phPts.some((p) => Math.hypot((v.lat - p.lat) * 111320, (v.lng - p.lng) * 89500) < 3))
    .map((v) => ({ venue_id: v.venue_id, name: v.name, category: v.category }));

  // Category coverage by commune. Yardstick: Overture places (confidence >= 0.5) of the same kind in
  // the same commune. Overture is incomplete too, so a low ratio marks a likely gap, not a measurement.
  const KINDS = ['food', 'stay', 'agency', 'culture', 'outdoor', 'entertainment', 'sport_wellness', 'nightlife', 'shopping'];
  const comms = q('select name, geometry from communes where region_id = ?', regionId).map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const communeAt = (p) => comms.find((c) => inGeometry(p, c.g))?.name ?? null;
  const cov = new Map(); const cell = (c, k) => { const key = `${c}|${k}`; if (!cov.has(key)) cov.set(key, { google: 0, overture: 0 }); return cov.get(key); };
  for (const p of P) { if (!LOCATED.has(p.coord_flag)) continue; const k = groupOf(p.category); if (KINDS.includes(k)) cell(p.commune ?? '(none)', k).google++; }
  for (const o of q(`select lat, lng, category from overture_places where region_id = ? and confidence >= 0.5 and category is not null`, regionId)) {
    const k = groupOf(o.category.replace(/_/g, ' ')); if (KINDS.includes(k)) cell(communeAt(o) ?? '(none)', k).overture++;
  }
  R.kindTotals = KINDS.map((k) => { let g = 0, o = 0; for (const [key, v] of cov) if (key.endsWith(`|${k}`)) { g += v.google; o += v.overture; } return { kind: k, google: g, overture: o }; });
  R.gaps = [...cov].map(([key, v]) => { const [commune, kind] = key.split('|'); return { commune, kind, ...v }; })
    .filter((x) => x.overture >= 5 && x.google < x.overture * 0.5 && x.commune !== '(none)').sort((a, b) => (b.overture - b.google) - (a.overture - a.google)).slice(0, 40);
  R.communeKinds = comms.map((c) => ({ commune: c.name, ...Object.fromEntries(KINDS.map((k) => [k, cov.get(`${c.name}|${k}`)?.google ?? 0])) }));

  R.runs = q(`select id, command, started_at, finished_at, round((julianday(finished_at) - julianday(started_at)) * 24, 2) hours, stats from runs where finished_at is not null and (command like 'discover%' or command like 'enrich%') order by id`)
    .map((r) => ({ ...r, stats: JSON.parse(r.stats ?? '{}') }));
  const dbFile = path.join(DATA, 'discovery.sqlite');
  R.storage = { db: fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0, dataDir: dirSize(DATA), freeGb: (() => { try { const s = fs.statfsSync(DATA); return +(s.bavail * s.bsize / 1e9).toFixed(1); } catch { return null; } })() };
  const remaining = (jt.total ?? 0) - (jt.done ?? 0);
  R.estimates = { note: 'ESTIMATES, not measurements', avgSecondsPerSearch: jt.ms ? +(jt.ms / 1000).toFixed(1) : null,
    remainingSearches: remaining, hoursAt2Workers: jt.ms ? +((remaining * (jt.ms / 1000 + 2.25)) / 2 / 3600).toFixed(1) : null,
    bytesPerPlace: P.length ? Math.round(R.storage.db / P.length) : null };

  const out = path.join(DATA, 'reports'); fs.mkdirSync(out, { recursive: true });
  const stamp = R.generated.slice(0, 16).replace(/[:T]/g, '-');
  fs.writeFileSync(path.join(out, `${regionId}-${stamp}.json`), JSON.stringify(R, null, 2));
  const c = R.completeness; const md = [];
  md.push(`# Destination discovery: ${regionId}`, '', `Generated ${R.generated}. Measured from the local discovery database unless marked ESTIMATE.`, '');
  md.push('## Search coverage', '', `| | |`, `|---|---|`, `| Grid cells | ${R.grid.cells} (${R.grid.base} base, ${R.grid.split} from splitting dense areas) |`,
    `| Searches done | ${jt.done ?? 0} of ${jt.total} (${pct(jt.done, jt.total)}) |`, `| Searches that hit the result ceiling and were split | ${jt.capped ?? 0} |`,
    `| Results returned (with repeats) | ${jt.results ?? 0} |`, '');
  md.push('### By category', '', '| Category | Searches done | Results | New places |', '|---|---|---|---|', ...R.byCategory.map((r) => `| ${r.category} | ${r.done}/${r.jobs} | ${r.results} | ${r.new_places} |`), '');
  md.push('## Places discovered', '', `**${P.length}** distinct Google listings in ${regionId}.`, '',
    '| Kind | Places |', '|---|---|', ...Object.entries(R.groups).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([g, n]) => `| ${g} | ${n} |`), '');
  md.push('### Against the production catalogue', '', `| | |`, '|---|---|', `| Already in the catalogue (duplicates) | ${R.catalogue.duplicate} |`, `| Possible matches, need review | ${R.catalogue.possible} |`,
    `| New (not in the catalogue) | ${R.catalogue.new} |`, `| Catalogue venues re-found by the grid | ${R.catalogue.catalogueRefound} of ${cat} |`, `| Likely duplicate listings within Google | ${R.catalogue.internalDuplicatePairs} pairs |`, '');
  const FLAG_TEXT = { ok: 'genuine point', shared_point: 'genuine, several tenants on one building point', boundary_edge: 'genuine, 0.5-5 km past the simplified outline (coast) and the address names an Algiers commune; review',
    placeholder_point: 'Google placeholder (no known position): excluded from maps', search_centre: 'Google returned our search point: excluded from maps', outside_region: 'in a neighbouring province (over 5 km out, or 0.5-5 km out with an address naming another town): kept, excluded from maps', missing: 'no coordinates: excluded' };
  md.push('### Coordinates', '', `Every discovery has exactly one flag; the rows add up to ${P.length}.`, '', '| Check | Places | Meaning |', '|---|---|---|', ...Object.entries(R.coords).sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} | ${FLAG_TEXT[k] ?? ''} |`),
    `| **shown on a map** | **${located.length}** | ok + shared_point + boundary_edge |`, '');
  md.push('### Completeness', '', '| Field | Places | Share |', '|---|---|---|', ...['phone', 'website_any', 'website_own', 'website_social', 'hours', 'rating', 'reviews_10plus', 'description', 'price_range', 'thumbnail'].map((k) => `| ${k} | ${c[k]} | ${pct(c[k], c.base)} |`), '');
  const a = R.agencies;
  md.push('## Travel agencies', '', `| | |`, '|---|---|', `| Agencies found on Google | ${a.google} |`, `| with a phone | ${a.withPhone} |`, `| with their own website | ${a.withOwnWebsite} |`, `| with only a social page | ${a.withSocialOnly} |`,
    `| Websites read | ${a.sitesRead} (failed ${a.sitesFailed}; domain no longer exists ${a.deadDomains}) |`, `| Emails found on their sites | ${a.emailsFound} |`, `| Agencies with published offers | ${a.agenciesWithOffers} |`, `| Published offers (price + trip on the page) | ${a.publishedOffers} (plus ${a.staleOffers} on pages dated 2024 or earlier, ${a.dynamicPrices} booking-engine prices: excluded) |`,
    `| Travel businesses in Overture | ${a.overtureTravel?.n ?? 0} (confidence ≥0.7: ${a.overtureTravel?.conf ?? 0}, website ${a.overtureTravel?.web ?? 0}, phone ${a.overtureTravel?.ph ?? 0}) |`, `| Travel agents in OpenStreetMap | ${a.osmTravel} |`,
    `| Overture-only agency websites read | ${a.overtureOnly.sitesRead} of ${a.overtureOnly.sitesTried} (emails on ${a.overtureOnly.withEmail}; ${a.overtureOnly.publishedOffers} published offers from ${a.overtureOnly.agenciesWithOffers} agencies) |`, '');
  if (a.destinations.length) md.push('| Destination | Offers | Agencies | From (DZD) | To (DZD) |', '|---|---|---|---|---|', ...a.destinations.map((d) => `| ${d.destination} | ${d.offers} | ${d.agencies} | ${d.dzd_from ?? '–'} | ${d.dzd_to ?? '–'} |`), '');
  const e = R.enrichment;
  md.push('## Website enrichment', '', `| | |`, '|---|---|', ...Object.entries(e).map(([k, v]) => `| ${k} | ${v} |`), '');
  const s = R.supplementary;
  md.push('## Supplementary sources', '', `| | |`, '|---|---|', `| Overture places in region | ${s.overture.n} (confidence ≥0.7: ${s.overture.conf70 ?? 0}) |`, `| linked to a Google discovery | ${s.overtureLinked} |`,
    `| OpenStreetMap named places | ${s.osm} |`, `| linked to a Google discovery | ${s.osmLinked} |`, `| Places with an independent (non-Google) source | ${R.clearance.n} |`, '',
    'Confident Overture places the grid has not found (candidates for more keywords):', '', '| Overture category | Places |', '|---|---|', ...s.overtureUnlinkedConfident.map((r) => `| ${r.category} | ${r.n} |`), '');
  md.push('## Geography', '', '| Commune | Base cells | Places | Searches done |', '|---|---|---|---|', ...R.communes.map((r) => `| ${r.commune} | ${r.cells} | ${r.places} | ${r.jobs_done}/${r.jobs} |`), '');
  if (R.emptyCells.length) md.push(`Cells with no results after 5+ searches (sea, farmland or gaps): ${R.emptyCells.map((x) => `${x.commune} (${x.lat}, ${x.lng})`).join('; ')}`, '');
  md.push('## Category coverage', '', 'Located Google discoveries per kind, against Overture places of the same kind (confidence ≥ 0.5). Overture is incomplete as well: a ratio is a pointer to gaps, not a measured completeness.', '',
    '| Kind | Google (located) | Overture | Google ÷ Overture |', '|---|---|---|---|', ...R.kindTotals.map((k) => `| ${k.kind} | ${k.google} | ${k.overture} | ${k.overture ? (k.google / k.overture).toFixed(2) : '–'} |`), '',
    '### Likely gaps (commune × kind where Google has under half of Overture)', '', '| Commune | Kind | Google | Overture |', '|---|---|---|---|', ...R.gaps.map((g) => `| ${g.commune} | ${g.kind} | ${g.google} | ${g.overture} |`), '',
    '### Kinds per commune (located Google discoveries)', '', `| Commune | ${['food', 'stay', 'agency', 'culture', 'outdoor', 'entertainment', 'sport_wellness', 'nightlife', 'shopping'].join(' | ')} |`, `|---|${'---|'.repeat(9)}`,
    ...R.communeKinds.sort((a, b) => a.commune.localeCompare(b.commune)).map((r) => `| ${r.commune} | ${['food', 'stay', 'agency', 'culture', 'outdoor', 'entertainment', 'sport_wellness', 'nightlife', 'shopping'].map((k) => r[k]).join(' | ')} |`), '');
  md.push('## Catalogue venues on Google placeholder points', '', `${R.cataloguePlaceholders.length} production venues have coordinates equal to a point where Google parks listings it cannot place. They are probably shown at a wrong spot in the app today. Review list (no production change made):`, '',
    ...R.cataloguePlaceholders.map((v) => `- ${v.name} (${v.category}) \`${v.venue_id}\``), '');
  const dr = R.runs.filter((r) => r.command.startsWith('discover'));
  md.push('## Processing runs (measured)', '', `Discovery: ${dr.length} recorded runs, ${dr.reduce((n, r) => n + (r.hours ?? 0), 0).toFixed(1)} h of running, ${dr.reduce((n, r) => n + (r.stats.jobs ?? 0), 0)} searches, lowest free memory ${Math.min(...dr.map((r) => r.stats.min_free_mb ?? Infinity).filter(Number.isFinite))} MB, ${dr.reduce((n, r) => n + (r.stats.memory_pauses ?? 0), 0)} memory pauses. Runs stopped from outside (low-memory kills) record no finish and are not in this table.`, '',
    '| Run | Started (UTC) | Hours | Searches / sites | New places | Lowest free MB | Memory pauses |', '|---|---|---|---|---|---|---|',
    ...R.runs.map((r) => `| ${r.command.split(' ')[0]} #${r.id} | ${r.started_at} | ${r.hours} | ${r.stats.jobs ?? r.stats.done ?? '–'} | ${r.stats.new_places ?? '–'} | ${r.stats.min_free_mb ?? '–'} | ${r.stats.memory_pauses ?? 0} |`), '');
  md.push('## Storage and processing', '', `Database ${mb(R.storage.db)}, data folder ${mb(R.storage.dataDir)}, ${R.storage.freeGb} GB free.`, '',
    `ESTIMATE: ${R.estimates.avgSecondsPerSearch ?? '–'} s per search; ${remaining} searches left ≈ ${R.estimates.hoursAt2Workers ?? '–'} h with 2 workers; ~${R.estimates.bytesPerPlace ?? '–'} bytes per place in the database.`, '');
  const mdFile = path.join(out, `${regionId}-${stamp}.md`);
  fs.writeFileSync(mdFile, md.join('\n'));
  fs.copyFileSync(mdFile, path.join(out, `${regionId}-latest.md`));
  log(`report: ${mdFile}`);
  return R;
}
