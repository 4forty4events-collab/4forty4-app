// Restolink (app.restolink.net) is a QR-menu platform many Algerian restaurants use; the menu a
// business publishes there is served as JSON at pro.restolink.net/api/v1/qrmenu/<code>, the same
// data its public menu page shows. A restaurant's code appears in links such as
// app.restolink.net/i/<code> or /m/<code> (Instagram bios, websites, listings).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';

const UA = 'PurdayCatalogueBot/1.0 (venue enrichment; https://purday.app)';

export function codeFrom(url) {
  const m = String(url ?? '').match(/app\.restolink\.net\/(?:i|m)\/([A-Za-z0-9_-]+)/) ?? String(url ?? '').match(/m\.restolink\.net\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

export async function fetchMenu(code) {
  const r = await fetch(`https://pro.restolink.net/api/v1/qrmenu/${encodeURIComponent(code)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) return null;
  const j = await r.json();
  const dir = path.join(DATA, 'enrich', 'restolink'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${code}.json`), JSON.stringify(j));
  return j;
}

// Purday menu items in the store's own category order; disabled categories and items are left out.
export function itemsOf(j, { retrieved = new Date().toISOString().slice(0, 10) } = {}) {
  const cats = (j?.categories ?? []).filter((c) => c.is_enabled).sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  const order = new Map(cats.map((c, i) => [c.id, i]));
  const code = j?.storeSettings?.unique_qr_code;
  const source = code ? `https://app.restolink.net/m/${code}` : null;
  const currency = /^(DA|DZD)$/i.test(j?.storeSettings?.currency ?? 'DA') ? 'DZD' : j.storeSettings.currency;
  return (j?.menuItems ?? [])
    .filter((it) => it.is_enabled && order.has(it.category_id))
    .sort((a, b) => order.get(a.category_id) - order.get(b.category_id) || (a.priority ?? 0) - (b.priority ?? 0))
    .map((it) => {
      const price = Number(it.price);
      const desc = String(it.description ?? '').replace(/^\(\s*/, '').replace(/\s*\)$/, '').trim();
      return {
        section: it.category_title?.trim() || null,
        name: String(it.title).trim(),
        ...(price > 0 ? { price } : {}),
        ...(desc && desc.toLowerCase() !== String(it.title).trim().toLowerCase() ? { description: desc } : {}),
        ...((it.variants ?? []).length ? { variants: it.variants.map((v) => ({ name: v.title ?? v.name, price: Number(v.price) || undefined })) } : {}),
        currency, source, retrieved,
      };
    });
}
