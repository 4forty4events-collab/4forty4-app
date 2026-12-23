// Facts read from text that came out of an image (OCR), a PDF or a web page. Only what the text
// says; nothing inferred. Shared by vision.mjs and documents.mjs.
import { DEST_RE, DATES, OLD_YEAR } from './enrich.mjs';
import { phoneKey } from './normalize.mjs';

// Menu prices are often 2-4 digits ("350 DA"); package prices 5-7 ("185 000 DA").
const MONEY = /(?:(\d{1,3}(?:[ .  ]\d{3})+|\d{2,7})(?:[.,]\d{1,2})?\s*(DA|DZD|dinars?|د\.?ج|دج|دينار|€|EUR|euros?)(?![A-Za-z\u0600-\u06FF]))|(?:\b(DA|DZD|€)\s*(\d{1,3}(?:[ .  ]\d{3})+|\d{2,7}))/gi;
const PHONE = /(?:\+213|00213|\b0)[\s.-]?[5-7](?:[\s.-]?\d){8}\b|(?:\+213|00213|\b0)[\s.-]?[2-4]\d(?:[\s.-]?\d){6,7}\b/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TRIP = /voyage|s[ée]jour|circuit|omra|umrah|hajj|excursion|croisi[èe]re|package|forfait|vol\b|h[ôo]tel|nuit|night|رحلة|رحلات|عمرة|حج|سياحة|سفر|إقامة|اقامة|فندق|ليال|طيران/i;
const MENU_WORD = /menu|carte|entr[ée]es?|plats?|desserts?|boissons?|pizzas?|sandwich|burger|tacos|salade|grillade|poisson|viande|caf[ée]|th[ée]|jus|cr[êe]pe|glace|petit[- ]d[ée]jeuner|formule|قائمة|طعام|بيتزا|شاورما|سندويش|مشويات|سمك|حلويات|قهوة|عصير|طبق|وجبة|مثلجات/i;
const YEAR = /\b(20[12]\d)\b/;

export function moneyIn(line) {
  const out = [];
  for (const m of line.matchAll(MONEY)) {
    const num = (m[1] ?? m[4] ?? '').replace(/[ .  ]/g, ''); const cur = /€|eur/i.test(m[0]) ? 'EUR' : 'DZD';
    const value = Number(num);
    if (!value || value < 20 || value > 50_000_000) continue;
    if (value >= 1990 && value <= 2035 && YEAR.test(line.replace(m[0], ''))) continue; // a year beside "DA"
    out.push({ text: m[0].trim(), value, currency: cur });
  }
  return out;
}

// OCR lines -> rows (words on the same baseline), top to bottom.
export function rowsFromOcr(lines) {
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x - b.x); const rows = [];
  for (const l of sorted) {
    const r = rows.find((x) => Math.abs(x.y - l.y) <= Math.max(6, (l.h ?? 12) * 0.6));
    if (r) { r.parts.push(l); } else rows.push({ y: l.y, parts: [l] });
  }
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// Facts in a block of rows. Returns [{kind, value, price_value, currency, context, confidence}].
export function factsFrom(rows, { year = new Date().getFullYear() } = {}) {
  const text = rows.join('\n'); const facts = [];
  const menuish = MENU_WORD.test(text); const tripish = TRIP.test(text) || DEST_RE.test(text);
  rows.forEach((row, i) => {
    const prices = moneyIn(row);
    const ctx = rows.slice(Math.max(0, i - 2), i + 2).join(' · ').slice(0, 300);
    for (const p of prices) {
      const name = row.replace(p.text, '').replace(/[.…·_\-–:]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
      const dest = (ctx.match(DEST_RE) ?? [])[1];
      if (tripish && (dest || p.value >= 5000)) facts.push({ kind: 'package', value: `${dest ?? (name || rows[i - 1] || '').slice(0, 80)} — ${p.text}`, price_value: p.value, currency: p.currency, context: ctx, confidence: dest ? 0.7 : 0.5 });
      else if (name.length >= 3 && /[A-Za-zÀ-ÿ؀-ۿ]{3}/.test(name) && p.value < 20000) facts.push({ kind: 'menu_item', value: name.slice(0, 80), price_value: p.value, currency: p.currency, context: ctx, confidence: menuish ? 0.7 : 0.5 });
      else facts.push({ kind: 'price', value: p.text, price_value: p.value, currency: p.currency, context: ctx, confidence: 0.5 });
    }
  });
  for (const m of text.matchAll(PHONE)) { const k = phoneKey(m[0]); if (k) facts.push({ kind: 'phone', value: k, context: null, confidence: 0.8 }); }
  for (const m of text.matchAll(EMAIL)) facts.push({ kind: 'email', value: m[0].toLowerCase(), context: null, confidence: 0.8 });
  for (const m of text.matchAll(new RegExp(DEST_RE.source, 'gi'))) facts.push({ kind: 'destination', value: m[1], context: null, confidence: 0.6 });
  for (const m of text.matchAll(new RegExp(DATES.source, 'gi'))) facts.push({ kind: 'date', value: m[0], context: null, confidence: 0.6 });
  const years = [...text.matchAll(/\b(20[12]\d)\b/g)].map((m) => Number(m[1]));
  // Freshness: the latest year printed decides; no year means undated (never "current").
  const latest = years.length ? Math.max(...years) : null;
  const freshness = latest == null ? 'undated' : latest >= year ? 'current_year' : OLD_YEAR.test(String(latest)) ? 'stale' : 'last_year';
  const seen = new Set();
  return { facts: facts.filter((f) => { const k = `${f.kind}|${f.value}`; if (seen.has(k)) return false; seen.add(k); return true; }), freshness, latestYear: latest, menuish, tripish };
}

// Dated events on a venue's own pages: a line naming an event with a full date (day, month, year).
// Upcoming only if the date is today or later; past events are reported, never offered.
const MONTHS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const EVENT = /\b(concert|festival|spectacle|soir[ée]e|exposition|expo\b|gala|projection|tournoi|salon\b|foire|f[êe]te|show|conf[ée]rence|vernissage|atelier|workshop|match|r[ée]veillon|nouvel an)\b/i;
export function parseDate(t) {
  let m = t.match(/\b(\d{1,2})(?:er)?\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|january|february|march|april|may|june|july|august|september|october|november|december)\s+(20[2-3]\d)\b/i);
  if (m) return new Date(Date.UTC(+m[3], (MONTHS[m[2].toLowerCase()] ?? MONTHS[m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')]) - 1, +m[1]));
  m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20[2-3]\d)\b/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return null;
}
export function eventsIn(lines, today = new Date()) {
  const out = []; const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  lines.forEach((l, i) => {
    if (!EVENT.test(l)) return;
    const ctx = [lines[i - 1] ?? '', l, lines[i + 1] ?? ''].join(' · ');
    const d = parseDate(l) ?? parseDate(ctx); if (!d || isNaN(d)) return;
    out.push({ title: l.slice(0, 140), date: d.toISOString().slice(0, 10), upcoming: d.getTime() >= t0, context: ctx.slice(0, 300) });
  });
  return out;
}

// Arabic OCR (RapidOCR) reads Arabic words well but garbles digits inside Arabic lines; Windows OCR
// (French) reads the digits but not the words. Join them by line: each Arabic line takes the numbers
// Windows OCR found at the same height, and its own digits are dropped.
export function mergeArabic(arLines, winLines) {
  const AR = /[\u0600-\u06FF]/;
  const out = [];
  for (const a of arLines ?? []) {
    if (!AR.test(a.text)) continue; // Latin text is Windows OCR's job
    const words = a.text.replace(/[0-9\u0660-\u0669\u06F0-\u06F9]+/g, ' ').replace(/\s+/g, ' ').trim();
    const mid = a.y + (a.h ?? 0) / 2;
    const nums = (winLines ?? []).filter((w) => Math.abs((w.y + (w.h ?? 0) / 2) - mid) <= Math.max(a.h ?? 0, w.h ?? 0) * 0.6)
      .flatMap((w) => w.text.match(/\d{1,3}(?:[ .]\d{3})+|\d{2,}/g) ?? []);
    // Logical order is "price currency": put the numbers before a trailing دج (OCR often glues it on).
    const cur = words.match(/\s*(دج|د\.ج|دينار)$/);
    const stem = cur ? words.slice(0, cur.index).trim() : words;
    out.push([stem, ...nums, cur && nums.length ? cur[1] : cur ? cur[1] : ''].join(' ').replace(/\s+/g, ' ').trim());
  }
  return out;
}

// Latest full date printed in an advert (dd/mm/yyyy, "12 mars 2026", "19 و 21 ديسمبر 2026").
const AR_MONTHS = { 'يناير': 1, 'جانفي': 1, 'فبراير': 2, 'فيفري': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'أفريل': 4, 'افريل': 4, 'ماي': 5, 'مايو': 5, 'يونيو': 6, 'جوان': 6,
  'يوليو': 7, 'جويلية': 7, 'أغسطس': 8, 'اغسطس': 8, 'أوت': 8, 'اوت': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12 };
export function latestDate(text) {
  const ds = [];
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20[2-3]\d)\b/g)) if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) ds.push(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  // Full and abbreviated French months ("7 avr. 2025", "23 déc. 2026").
  for (const m of text.matchAll(/\b(\d{1,2})(?:er)?\s+(janv(?:ier)?|f[ée]vr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[uû]t|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[ée]c(?:embre)?)\.?\s+(20[2-3]\d)\b/gi)) {
    const k = m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mo = MONTHS[k] ?? Object.entries(MONTHS).find(([name]) => name.startsWith(k.slice(0, k === 'juin' || k === 'juil' ? 4 : 3)) && (k.slice(0, 3) !== 'jui' || name.slice(0, 4) === k.slice(0, 4)))?.[1];
    if (mo) ds.push(Date.UTC(+m[3], mo - 1, +m[1]));
  }
  for (const m of text.matchAll(/(\d{1,2})(?:\s*(?:و|-|،|,)\s*(\d{1,2}))*\s+([\u0600-\u06FF]+)\s+(20[2-3]\d)/g)) {
    const mo = AR_MONTHS[m[3]]; if (mo) ds.push(Date.UTC(+m[4], mo - 1, Math.max(+m[1], +(m[2] ?? 0))));
  }
  return ds.length ? new Date(Math.max(...ds)) : null;
}
// What an advert is, as of today: dated departures all in the past -> expired; otherwise by year.
export function offerKind(text, freshness, today = new Date()) {
  const d = latestDate(text);
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (d && d.getTime() < t0) return 'expired';
  if (d) return 'published';
  return freshness === 'current_year' ? 'published' : freshness === 'stale' ? 'possibly_stale' : freshness === 'last_year' ? 'last_year' : 'undated_advert';
}
export const MIN_PACKAGE_DZD = 5000;
