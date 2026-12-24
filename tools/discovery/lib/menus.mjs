// Menu extraction: turns a business's own published menu (a rendered web page, a PDF, a caption,
// OCR text) into Purday's menu items [{ section, name, description?, price }]. Pure functions;
// nothing here invents an item or a price: every item is a name read next to a price read.

const CUR = '(?:DZD|DA|د\\.?ج|دج|dinars?)';
const NUM = '(\\d{1,3}(?:[ \\u00a0.]\\d{3})+|\\d{2,6})(?:[.,](\\d{1,2}))?';
const PRICE_TOKEN = new RegExp(`^(?:${CUR}\\s*${NUM}|${NUM}\\s*${CUR})$`, 'i');
const PRICE_IN_LINE = new RegExp(`(?:${CUR}\\s*${NUM}|${NUM}\\s*${CUR})`, 'i');

export function priceOf(s) {
  const m = String(s ?? '').trim().match(PRICE_TOKEN);
  if (!m) return null;
  const whole = (m[1] ?? m[3] ?? '').replace(/[  .]/g, '');
  const v = Number(whole);
  return v >= 20 && v <= 200000 ? v : null;
}

// Visible text of an HTML document as an ordered list of tokens (one per text node).
export function tokensOf(html) {
  const s = String(html ?? '').replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const ent = (x) => x.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return s.split(/<[^>]+>/).map((x) => ent(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// availability and merchandising labels sit between an item and its price; they are not items
const MARKER = /^(non disponible|indisponible|out of stock|sold out|épuisé|rupture( de stock)?|disponible seulement en magasin|available in store only|le plus commandé|best ?seller|populaire|popular|nouveau|new|trending products|featured|recommandé|à partir de .*|from .*|ewallet|points)$/i;
const NOISE = /^(ajouter( au panier)?|add( to (cart|basket|bag|bucket))?|commander|order( now)?|acheter|buy|voir|view|details|détails|more|plus|\+|-|x|×|qty|quantité|menu|cart|panier|0|livraison|à emporter|delivery|takeaway)$/i;

// Items from a token stream where a price token follows its item (rendered menu pages, ordering sites).
export function pricedItems(tokens) {
  // drop buttons, numbering ("01"), emoji and counters ("7 items"): no letters means no item name
  const t = tokens.filter((x) => !NOISE.test(x) && (priceOf(x) != null || (/\p{L}/u.test(x) && !/^\d+\s*(items?|articles?|produits?|plats?|propositions?|pi[eè]ces? au choix)$/i.test(x) && !MARKER.test(x))));
  const counts = new Map(); for (const x of t) counts.set(x, (counts.get(x) ?? 0) + 1);
  const priceIdx = t.map((x, i) => (priceOf(x) != null ? i : -1)).filter((i) => i >= 0);
  const repeated = (x) => (counts.get(x) ?? 0) > Math.max(4, priceIdx.length * 0.3); // the brand name printed under every item
  // Section names the page itself lists before the first price (a category nav) and repeats as headings.
  const first = priceIdx[0] ?? t.length;
  const navSet = new Set(t.slice(0, first).filter((x) => x.length <= 40 && (counts.get(x) ?? 0) >= 2 && priceOf(x) == null));
  const isSection = (x) => (navSet.size >= 3 ? navSet.has(x) : x.length <= 40 && !/\d{2,}/.test(x));
  const items = []; let prev = -1;
  for (const i of priceIdx) {
    const window = [];
    for (let j = i - 1; j > prev && j >= i - 6; j--) { const x = t[j]; if (priceOf(x) == null && !repeated(x)) window.unshift({ x, j }); }
    prev = i;
    // collapse a description that only repeats the name ("Pepsi 2Ltr" / "Pepsi 2Ltr")
    for (let k = window.length - 1; k > 0; k--) if (window[k].x.toLowerCase() === window[k - 1].x.toLowerCase()) window.splice(k, 1);
    if (!window.length) continue;
    // [heading…] name [description]: headings first, then the item's own name, then its description
    const secs = []; while (window.length > 1 && isSection(window[0].x) && (navSet.size >= 3 || window.length > 2)) secs.push(window.shift().x);
    // a sentence ("A curated selection of artisanal ice cream.") introduces a section, it is not an item
    while (window.length > 1 && window[0].x.length > 45 && /[.!]$/.test(window[0].x)) window.shift();
    // two short labels and no description: the first is a heading ("Entrées Chaudes" / "Chorba Frik")
    const looksDesc = (x) => x.length > 40 || /,| - | \/ |\bet\b|\band\b|\bwith\b|\bavec\b/i.test(x);
    if (window.length === 2 && !looksDesc(window[1].x) && window[0].x.length <= 40 && (navSet.size < 3 || !navSet.has(window[1].x))) secs.push(window.shift().x);
    const name = window[0]; const desc = window.length > 1 ? window[window.length - 1].x : null;
    const section = secs.pop() ?? null;
    if (navSet.has(name.x)) continue;
    if (name.x.length < 2 || name.x.length > 90) continue;
    const it = { section, name: name.x, price: priceOf(t[i]) };
    if (desc && desc.length <= 160 && desc.toLowerCase() !== name.x.toLowerCase()) it.description = desc;
    items.push(it);
  }
  // carry a section forward until the next one
  let cur = null; for (const it of items) { if (it.section) cur = it.section; else it.section = cur; }
  return items;
}

// Items from plain text lines (PDF menus, captions, OCR): "Pizza Margherita ....... 800 DA".
// Lines without a currency count only when the document has many of them (a price list).
export function lineItems(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const bare = /^(.{3,80}?)[\s.·…:_-]{1,}(\d{2,3}(?:[ .]\d{3})?|\d{4,5})(?:[.,]\d{2})?\s*$/;
  const bareCount = lines.filter((l) => bare.test(l)).length;
  const out = []; let section = null;
  for (const l of lines) {
    const m = l.match(PRICE_IN_LINE);
    if (m) {
      const name = l.slice(0, m.index).replace(/[\s.·…:_-]+$/, '').trim();
      const v = priceOf(m[0]);
      if (v != null && name.length >= 3 && name.length <= 80 && /\p{L}/u.test(name)) { out.push({ section, name, price: v }); continue; }
    }
    const b = bareCount >= 8 && l.match(bare);
    if (b && /\p{L}/u.test(b[1])) { const v = Number(b[2].replace(/[ .]/g, '')); if (v >= 20 && v <= 200000) { out.push({ section, name: b[1].trim(), price: v }); continue; } }
    if (l.length <= 32 && /\p{L}/u.test(l) && !/\d/.test(l)) section = l;
  }
  return out;
}

// A menu is kept only when it reads like one: enough distinct priced items with plausible prices.
export function validMenu(items, { min = 5 } = {}) {
  const seen = new Set(); const out = [];
  for (const it of items) {
    const k = `${(it.section ?? '').toLowerCase()}|${it.name.toLowerCase()}|${it.price}`;
    if (seen.has(k)) continue; seen.add(k);
    if (/^(total|tva|tax|livraison|delivery|frais|minimum|sous-total)/i.test(it.name)) continue;
    out.push(it);
  }
  const prices = out.map((i) => i.price);
  const ok = out.length >= min && new Set(prices).size >= Math.min(3, out.length) && new Set(out.map((i) => i.name.toLowerCase())).size >= out.length * 0.6;
  return ok ? out : null;
}

// Links on a page that probably lead to its menu.
export function menuLinks(html, base) {
  const out = new Set();
  for (const m of String(html ?? '').matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,120}?)<\/a>/gi)) {
    const href = m[1], label = m[2].replace(/<[^>]+>/g, ' ');
    if (/menu|carte|nos-plats|our-food|food|tarif|price|prix|commander|order|restaurant|restauration|dining|gastronomi|buffet|bar|lounge|room-service|petit-d[eé]jeuner|breakfast|brunch|المنيو|قائمة|مطعم|\.pdf(\?|$)/i.test(`${href} ${label}`) && !/facebook|instagram|tiktok|wa\.me|whatsapp|mailto:|tel:/i.test(href)) {
      try { out.add(new URL(href, base).href.split('#')[0]); } catch { /* bad href */ }
    }
  }
  return [...out].slice(0, 8);
}

// A schema.org Menu a site publishes as JSON-LD (Menu > MenuSection > MenuItem, offers.price).
// Items the site marks out of stock are left out. Returns [] when the page has none.
export function jsonLdMenu(html) {
  const items = [];
  const walk = (node, section) => {
    if (Array.isArray(node)) { node.forEach((n) => walk(n, section)); return; }
    if (!node || typeof node !== 'object') return;
    const type = [].concat(node['@type'] ?? []);
    if (type.includes('MenuSection')) section = node.name ?? section;
    if (type.includes('MenuItem')) {
      const offer = [].concat(node.offers ?? [])[0] ?? {};
      const price = Number(offer.price);
      const out = /OutOfStock|Discontinued|SoldOut/i.test(String(offer.availability ?? ''));
      if (node.name && !out) items.push({ section: section ?? null, name: String(node.name).trim(), ...(price > 0 ? { price } : {}), ...(node.description ? { description: String(node.description).trim().slice(0, 300) } : {}) });
      return;
    }
    for (const k of ['hasMenu', 'hasMenuSection', 'hasMenuItem', '@graph']) if (node[k]) walk(node[k], section);
  };
  for (const m of String(html ?? '').matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1]), null); } catch { /* not JSON */ }
  }
  return items;
}
