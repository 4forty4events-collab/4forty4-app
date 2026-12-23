// Facts read from text that came out of an image (OCR), a PDF or a web page. Only what the text
// says; nothing inferred. Shared by vision.mjs and documents.mjs.
import { DEST_RE, DATES, OLD_YEAR } from './enrich.mjs';
import { phoneKey } from './normalize.mjs';

// Menu prices are often 2-4 digits ("350 DA"); package prices 5-7 ("185 000 DA").
const MONEY = /(?:(\d{1,3}(?:[ .  ]\d{3})+|\d{2,7})(?:[.,]\d{1,2})?\s*(DA|DZD|dinars?|د\.?ج|دج|€|EUR|euros?)\b)|(?:\b(DA|DZD|€)\s*(\d{1,3}(?:[ .  ]\d{3})+|\d{2,7}))/gi;
const PHONE = /(?:\+213|00213|\b0)[\s.-]?[5-7](?:[\s.-]?\d){8}\b|(?:\+213|00213|\b0)[\s.-]?[2-4]\d(?:[\s.-]?\d){6,7}\b/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TRIP = /voyage|s[ée]jour|circuit|omra|umrah|hajj|excursion|croisi[èe]re|package|forfait|vol\b|h[ôo]tel|nuit|night|رحلة|عمرة/i;
const MENU_WORD = /menu|carte|entr[ée]es?|plats?|desserts?|boissons?|pizzas?|sandwich|burger|tacos|salade|grillade|poisson|viande|caf[ée]|th[ée]|jus|cr[êe]pe|glace|petit[- ]d[ée]jeuner|formule/i;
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
