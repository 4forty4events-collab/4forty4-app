// One person's plausible meal from a real menu. Pure.
// The kind of dish, so a day never proposes pizza twice: "Pizza 4 saisons" -> "pizza".
export const dishKey = (name) => String(name ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\u0600-\u06ff ]+/g, ' ').trim().split(/\s+/)[0] || null;
export const MEAL_CATEGORIES = ['restaurant', 'cafe', 'nightlife'];

function parsePrice(p) {
  if (typeof p === 'number') return p > 0 ? p : null;
  const n = Number(String(p ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function pickRandom(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

// Classify a menu section into a meal role. Accent-insensitive; matches the
// French section names menu-OCR produces. Supplements/toppings are excluded
// outright (a pizza "Double fromage" supplement is not a dish).
function roleForSection(section) {
  const s = (section ?? '').toLowerCase();
  if (/suppl|topping|garniture|accompagn|\bsauce\b|\bextra/.test(s)) return 'exclude';
  if (/boisson|drink|\bjus\b|caf[eé]|th[eé]|beverage|soda/.test(s)) return 'drink';
  if (/dessert|glace|p[âa]tisser|ice ?cream|viennoiser/.test(s)) return 'dessert';
  if (/entr[eé]e|starter|salad|soupe|appetiz/.test(s)) return 'starter';
  if (/plat|p[âa]tes|gratin|pizza|burger|grill|sandwich|tacos|panini|\bviande\b|main/.test(s)) return 'main';
  return 'other';
}

// Compose a plausible one-person meal — a real main + a drink + a dessert/starter
// — returning { total, items:[{name, price}] } or null. rng makes it vary per
// rebuild. The main is chosen at random among the SUBSTANTIAL mains (>= median of
// the mains section), so it's never the cheap floor and never a topping.
export function composeMeal(menu, rng = Math.random, { max = Infinity, avoid = null } = {}) {
  const items = (Array.isArray(menu) ? menu : [])
    .map((m) => ({ name: m?.name ?? null, price: parsePrice(m?.price), role: roleForSection(m?.section) }))
    .filter((x) => x.price != null && x.role !== 'exclude' && x.price <= max && !(x.role === 'main' && avoid?.has(dishKey(x.name))));
  if (items.length === 0) return null;

  const inRole = (r) => items.filter((x) => x.role === r).sort((a, b) => a.price - b.price);
  let mains = inRole('main');
  const drinks = inRole('drink');
  const desserts = inRole('dessert');
  const starters = inRole('starter');

  // No labeled mains (a menu with weak sections)? Treat the upper price half of
  // everything as the mains pool.
  if (mains.length === 0) {
    const sorted = [...items].sort((a, b) => a.price - b.price);
    mains = sorted.slice(Math.floor(sorted.length / 2));
  }
  if (mains.length === 0) return null;

  // Anchor a REAL main: random among mains priced at/above the mains' median, so
  // the long cheap tail of a big menu can never become the "main".
  const medianPrice = mains[Math.floor(mains.length / 2)].price;
  const bigMains = mains.filter((m) => m.price >= medianPrice);
  const chosen = [pickRandom(bigMains.length ? bigMains : mains, rng)];

  // Each extra only if the meal stays inside what is left to spend.
  const room = (list) => list.filter((x) => chosen.reduce((s, c) => s + c.price, 0) + x.price <= max);
  if (room(drinks).length) chosen.push(pickRandom(room(drinks), rng));
  // A third course most of the time: a dessert, else a starter.
  const third = room(desserts).length ? room(desserts) : room(starters);
  if (third.length && rng() < 0.8) chosen.push(pickRandom(third, rng));

  const total = chosen.reduce((s, it) => s + it.price, 0);
  return { total, items: chosen.map((it) => ({ name: it.name, price: it.price })) };
}

