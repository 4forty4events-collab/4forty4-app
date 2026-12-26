// Dated events and trips from an ordinary agenda or offers page (no machine-readable data).
// Pure. Works on any page that lists items as "link, title, date": it finds the family of links
// that lead to items, and reads the text between one item and the next.
//
// Nothing is guessed: a date without a year is not a date unless its weekday settles the year
// (then it is marked, for a person to confirm), a title is the page's own words, and what
// isn't stated stays null.

const MONTHS = {
  1: 'janvier|janv|jan|january|جانفي|يناير', 2: 'fevrier|fevr|fev|february|feb|فيفري|فبراير', 3: 'mars|march|mar|مارس', 4: 'avril|avr|april|apr|افريل|ابريل',
  5: 'mai|may|ماي|مايو', 6: 'juin|june|jun|جوان|يونيو', 7: 'juillet|juil|july|jul|جويلية|يوليو', 8: 'aout|august|aug|اوت|اغسطس',
  9: 'septembre|sept|sep|september|سبتمبر', 10: 'octobre|oct|october|اكتوبر', 11: 'novembre|nov|november|نوفمبر', 12: 'decembre|dec|december|ديسمبر',
};
export const WORD = Object.values(MONTHS).join('|').split('|').sort((a, b) => b.length - a.length).join('|');
export const monthOf = (w) => Number(Object.keys(MONTHS).find((k) => MONTHS[k].split('|').includes(w)));
export const fold = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0655]/g, '').replace(/[أإآ]/g, 'ا').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u2010-\u2015]/g, '-').toLowerCase();
export const iso = (y, m, d) => { const t = new Date(Date.UTC(+y, +m - 1, +d)); return t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d ? t.toISOString().slice(0, 10) : null; };

const DAYS = { 0: 'dimanche|sunday|الاحد', 1: 'lundi|monday|الاثنين|الاتنين', 2: 'mardi|tuesday|الثلاثاء', 3: 'mercredi|wednesday|الاربعاء', 4: 'jeudi|thursday|الخميس', 5: 'vendredi|friday|الجمعه|الجمعة', 6: 'samedi|saturday|السبت' };
export const DAYWORD = Object.values(DAYS).join('|'); export const dayOf = (w) => Number(Object.keys(DAYS).find((k) => DAYS[k].split('|').includes(w)));
// The one year, from a month ago to eleven months ahead, in which that date falls on that day.
function yearOf(weekday, d, month, now) {
  const y = new Date(now).getUTCFullYear(); const fits = [y - 1, y, y + 1].map((n) => iso(n, month, d)).filter((x) => x && new Date(x).getUTCDay() === weekday && Date.parse(x) > now - 31 * 864e5 && Date.parse(x) < now + 330 * 864e5);
  return fits.length === 1 ? fits[0] : null;
}

// Every full date in a text: [{ start, end, time, at }]. Ranges are kept whole. With `now`, a
// date without a year counts when its weekday settles it: { inferred: true }.
export function findDates(input, { now = null } = {}) {
  const s = fold(input); const out = []; let m;
  const add = (start, end, at, len, time) => { if (start && !out.some((o) => at < o.at + o.len && at + len > o.at)) out.push({ start, end: end && end > start ? end : null, time: time ?? null, at, len }); };
  const D = '(\\d{1,2})(?:er)?'; const M = `(${WORD})\\.?`; const SEP = '\\s*(?:-+>?|\u2192|au|to|until|الى|حتى)\\s*(?:le\\s+)?(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\\.?\\s+)?';
  const run = (re, f) => { const r = new RegExp(re, 'g'); while ((m = r.exec(s))) f(m); };
  run(`(20\\d\\d)-(\\d\\d)-(\\d\\d)t(\\d\\d:\\d\\d)`, (x) => add(iso(x[1], x[2], x[3]), null, x.index, x[0].length, x[4]));
  run(`(?<!\\d)${D}\\s+${M}\\s+(20\\d\\d)${SEP}${D}\\s+${M}\\s+(20\\d\\d)`, (x) => add(iso(x[3], monthOf(x[2]), x[1]), iso(x[6], monthOf(x[5]), x[4]), x.index, x[0].length));
  run(`(?<!\\d)${D}\\s+${M}${SEP}${D}\\s+${M}\\s+(20\\d\\d)`, (x) => { const a = monthOf(x[2]); const b = monthOf(x[4]); add(iso(a > b ? +x[5] - 1 : x[5], a, x[1]), iso(x[5], b, x[3]), x.index, x[0].length); });
  run(`(?:^|[^a-z])${M}\\s+${D},?\\s+(20\\d\\d)${SEP}${M}\\s+${D},?\\s+(20\\d\\d)`, (x) => add(iso(x[3], monthOf(x[1]), x[2]), iso(x[6], monthOf(x[4]), x[5]), x.index, x[0].length));
  run(`(?<!\\d)${D}\\s*(?:et|and|&|و)\\s*(?:${DAYWORD})?\\s*${D}\\s+${M}\\s+(20\\d\\d)`, (x) => { if (+x[2] === +x[1] + 1) add(iso(x[4], monthOf(x[3]), x[1]), iso(x[4], monthOf(x[3]), x[2]), x.index, x[0].length); });
  run(`(?<!\\d)${D}${SEP}${D}\\s+${M}\\s+(20\\d\\d)`, (x) => add(iso(x[4], monthOf(x[3]), x[1]), iso(x[4], monthOf(x[3]), x[2]), x.index, x[0].length));
  run(`(?<!\\d)${D}\\s+${M},?\\s+(20\\d\\d)`, (x) => add(iso(x[3], monthOf(x[2]), x[1]), null, x.index, x[0].length));
  run(`(?:^|[^a-z])${M}\\s+${D},?\\s+(20\\d\\d)`, (x) => add(iso(x[3], monthOf(x[1]), x[2]), null, x.index, x[0].length));
  run('(?<!\\d)(20\\d\\d)[/-](\\d{1,2})[/-](\\d{1,2})(?!\\d)', (x) => add(iso(x[1], x[2], x[3]), null, x.index, x[0].length));
  run('(?<!\\d)(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d)', (x) => add(iso(x[3], x[2], x[1]), null, x.index, x[0].length)); // day first, as written in Algeria
  if (now) run(`(${DAYWORD})\\s*,?\\s*(?:le\\s+)?${D}\\s+${M}(?!\\s*,?\\s*20\\d\\d)`, (x) => { const s1 = yearOf(dayOf(x[1]), x[2], monthOf(x[3]), now); const n0 = out.length; add(s1, null, x.index, x[0].length); if (out.length > n0) out[n0].inferred = true; });
  for (const o of out) if (!o.time) { const t = /^[\s,|a-z]{0,8}([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)(?!\d)/.exec(s.slice(o.at + o.len, o.at + o.len + 22)); if (t) o.time = `${t[1].padStart(2, '0')}:${t[2]}`; }
  return out.sort((a, b) => a.at - b.at).map(({ len: _l, ...o }) => o);
}

export const unescape = (t) => t.replace(/&(#x?[0-9a-f]+|amp|quot|apos|lt|gt|nbsp|eacute|egrave|agrave|rsquo|ndash|mdash|hellip);/gi, (_, e) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', rsquo: '’', ndash: '–', mdash: '—', hellip: '…' }[e.toLowerCase()] ?? (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ' ')));
function tokens(html, base) {
  const out = []; let h1 = false; const s = String(html ?? '').replace(/<(script|style|svg|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  for (const m of s.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>|<[^>]+>|([^<]+)/gi)) {
    if (m[3] != null) { const t = unescape(m[3]).replace(/\s+/g, ' ').trim(); if (t) out.push(h1 ? { t, h: true } : { t }); continue; }
    const hd = /^<(\/?)h[1-6]\b/i.exec(m[0]); if (hd) h1 = !hd[1];
    const h = m[1] ?? m[2]; if (h == null) continue;
    try { const u = new URL(unescape(h).trim(), base); if (/^https?:$/.test(u.protocol)) { u.hash = ''; out.push({ u: u.href, host: u.host }); } } catch { /* not a link */ }
  }
  return out;
}
const family = (href) => { const u = new URL(href); const p = u.pathname.replace(/\/+$/, '').split('/'); p.pop(); return u.searchParams.has('id') ? `${u.pathname}?id` : p.join('/') || '/'; };
const BUTTON = /^(afficher|calendrier|agenda|suivant|voir|view|see|lire|details?|plus|more|new|nouveau|upcoming|a venir|obtenir|reserver|acheter|book|buy|protege|inscription|en savoir|closed|ferme|sur reservation|gratuit|free|المزيد|احجز)\b/;
export function priceIn(text) {
  const m = /(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d{3,7})\s*\|?\s*(da|dzd|dinars?|دج)(?![a-z])/i.exec(String(text ?? ''));
  return m ? { price: Number(m[1].replace(/\D/g, '')), currency: 'DZD' } : { price: null, currency: null };
}
export function statusIn(text) {
  const s = fold(text);
  if (/\bannule|\bcancel+ed|ملغ/.test(s)) return 'cancelled'; if (/\breporte|\bpostponed|موجل|مؤجل/.test(s)) return 'postponed';
  return /\bcomplet\b|sold.?out|نفدت/.test(s) ? 'sold_out' : 'scheduled';
}

const LABEL = new RegExp(`^(trail|route|desert|piste|cross|music|musique|comedy|humour|theatre|cinema|concerts?|sports?|culture|(${WORD})\\s+20\\d\\d)$`); const WEEKDAY = /^(lun|mar|mer|jeu|ven|sam|dim|mon|tue|wed|thu|fri|sat|sun)/; const MONTH_HEAD = new RegExp(`^(${WORD})\\s+20\\d\\d$`);
export function extractListing(html, { pageUrl, now = Date.now() }) {
  const list = tokens(html, pageUrl); const host = new URL(pageUrl).host; const today = new Date(now).toISOString().slice(0, 10);
  const fam = new Map();
  list.forEach((k, i) => { if (k.u && k.host === host && k.u !== pageUrl && !/\/(author|category|tag|event_cat|event_loc|search[a-z-]*|log-?in|sign-?in|sign-?up|register|connexion|cart|panier)(\/|$|\?)/.test(k.u)) { const path = new URL(k.u).pathname; if (path === '/' || (path === new URL(pageUrl).pathname && !new URL(k.u).searchParams.has('id'))) return; const f = family(k.u); (fam.get(f) ?? fam.set(f, []).get(f)).push(i); } });
  const found = [];
  for (const at of fam.values()) {
    for (let n = 0; n < at.length; n += 1) {
      const url = list[at[n]].u; let e = n + 1; while (e < at.length && list[at[e]].u === url) e += 1;
      const from = at[n]; const to = Math.min(e < at.length ? at[e] : list.length, from + 60); n = e - 1;
      const words = list.slice(from, to).filter((k) => k.t).map((k) => k.t);
      const body = words.join(' | '); const all = findDates(body, { now });
      if (!all.length || (all[0].end ?? all[0].start) < today) continue; // its own date comes first; a later one belongs to something else
      const dates = all.filter((d) => (d.end ?? d.start) >= today);
      const slice = list.slice(from, to);
      const linked = slice.flatMap((k, j) => (k.u === url && slice[j + 1]?.t ? [slice[j + 1].t] : []));
      if (linked.some((w) => /^(protege|protected)\b/.test(fold(w)))) continue; // the site itself hides it
      const good = (w) => w.length >= 5 && !/^\d+\s+[a-z]+$/.test(fold(w)) && !LABEL.test(fold(w)) && !BUTTON.test(fold(w)) && fold(w).replace(/[\d\s/.,:|-]/g, '').length >= 4;
      // the item's own link text; when several, the one that names a date or place beats a slogan
      const headings = slice.filter((k) => k.h && good(k.t)).map((k) => k.t);
      const title = linked.filter(good).sort((x, y) => (findDates(y).length - findDates(x).length) || y.length - x.length)[0] ?? headings[0] ?? (linked.length > 1 && !headings.length ? null : words.slice(0, 8).filter((w) => good(w) && !(findDates(w)[0]?.at === 0 && w.length < 28))[0]);
      if (!title) continue;
      const own = findDates(title); const d = dates[0]; const dm = /(\d{1,2})\s*(?:jours?|days?|ايام|يوم)\s*(?:[/,&+-]|et|and|و)?\s*\d{1,2}\s*(?:nuits?|nights?|ليال)/.exec(fold(body)) ?? /(?<!dans |reste |in |\d)(\d{1,2})\s*(?:jours?|days?|ايام)(?![a-z])/.exec(fold(body)); const len = Number(dm?.[1] ?? 0);
      found.push({ from, to, url, title: title.slice(0, 200), startDate: d.start, endDate: d.end ?? (len >= 2 && len <= 30 ? new Date(Date.parse(d.start) + (len - 1) * 864e5).toISOString().slice(0, 10) : null), time: d.time, otherDates: dates.slice(1, 6).map((x) => x.start), titleDate: own[0]?.start ?? null, inferred: !!d.inferred, status: statusIn(body), ...priceIn(body), snippet: body.slice(0, 500) });
    }
  }
  // the same item seen through its author, category and "book" links: keep the fullest title
  const out = [];
  for (const f of found.sort((a, b) => b.title.length - a.title.length)) if (!out.some((o) => o.url === f.url || (o.startDate === f.startDate && f.from < o.to && f.to > o.from))) out.push(f);
  return out.sort((a, b) => a.startDate.localeCompare(b.startDate)).map(({ from: _a, to: _b, ...o }) => o);
}

// What kind of occasion, from its own words. A trip is somewhere you travel to with a group.
export function kindOf({ title, snippet = '', organiserKind }) {
  const s = fold(`${title} ${snippet}`);
  if (/\btrail\b|marathon|\bcourse a pied|\b(5|10|21|12|42) ?km\b|\brun\b|سباق/.test(s)) return 'sports';
  if (/\bcircuit\b|\bsejour|\bbivouac|\bcamping|\d ?nuits?\b|\bvoyage organise|randonnee|excursion/.test(fold(title))) return 'tourism'; // a trip with a DJ night is still a trip
  if (/\bconcert|\bdj\b|\bgala\b|orchestre|\brai\b|حفل/.test(fold(title))) return 'music_event';
  if (/festival|مهرجان/.test(fold(title))) return 'festival';
  if (organiserKind === 'agency' || /\bsejour|voyage|\btrip\b|\d ?nuits\b|en bus\b|excursion|randonnee|circuit touristique|bivouac|\bcamping|رحلة|خرجة/.test(s)) return 'tourism';
  return 'culture';
}
// Trade-only shows aren't a day out. They are flagged for the person reviewing, not dropped.
export const tradeOnly = (t) => /(agro|mechanica|constructech|environment|environnement)|\b(industr|pharma|metal|steel|mining|beverage|btp|equip|machin|logisti|petro|agro|packag|plast|recruit|emploi|summit|b2b|professionnel)/.test(fold(t));
export const titleKey = (t) => fold(t).replace(/\b(20\d\d|le|la|les|de|du|des|the|a|au|en)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function sameTitle(a, b) {
  const x = new Set(titleKey(a).split(' ').filter((w) => w.length > 2)); const y = new Set(titleKey(b).split(' ').filter((w) => w.length > 2)); if (!x.size || !y.size) return false;
  const both = [...x].filter((w) => y.has(w)).length; return both / Math.min(x.size, y.size) >= 0.75 && both >= Math.min(2, x.size, y.size);
}
