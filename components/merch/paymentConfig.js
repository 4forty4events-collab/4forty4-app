// Merch payment rules — pure (no React Native), so the Node tests can load them.
// Re-exported by catalog.js; import from there in app code.

// Manual payment methods: presentation + the field names the admin fills in. No values.
// `required` are the fields a buyer cannot pay without.
export const PAYMENT = {
  CCP: {
    label: 'CCP · Algérie Poste',
    tag: 'Virement CCP / BaridiMob',
    fields: ['Compte', 'Nom', 'RIP'],
    required: ['RIP'],
    note: 'Faites le virement, puis envoyez le reçu + adresse de livraison pour confirmer.',
  },
  EcoCash: {
    label: 'EcoCash · Zimbabwe',
    tag: 'EcoCash merchant',
    fields: ['Number', 'Name', 'Merchant code'],
    required: ['Number'],
    note: 'Pay the number above, then send your confirmation SMS + address to confirm.',
  },
};

// The sample values this file used to ship. The admin editor pre-filled them, so a save
// wrote them to merch_payment as if real (the CCP row in production still holds them).
// Any line carrying one of these is treated as not configured.
const OLD_PLACEHOLDERS = new Set([
  '0012345678 clé 09', '007 99999 0012345678 09', '+263 77 000 0000', '12345',
]);
const norm = (v) => String(v ?? '').trim();
export const isPlaceholderValue = (v) => OLD_PLACEHOLDERS.has(norm(v));

// The saved details for one method, or null when they can't be shown to a buyer:
// nothing saved, a required field missing, or any old sample value still present.
export function configuredPayment(method, saved) {
  const meta = PAYMENT[method];
  if (!meta || !saved || !Array.isArray(saved.lines)) return null;
  const lines = saved.lines.map(([k, v]) => [k, norm(v)]).filter(([, v]) => v);
  if (!lines.length || lines.some(([, v]) => isPlaceholderValue(v))) return null;
  const has = new Set(lines.map(([k]) => k));
  if (!meta.required.every((k) => has.has(k))) return null;
  return { ...meta, lines, note: saved.note ?? meta.note };
}

// Art-direction themes: a 2-stop diagonal `tint` + ambient halo `glow`. Shared by the
// static fallback below AND by DB products (the manager stores a theme KEY, resolved
// through here at render), so every card stays on-palette. Keep keys in sync with the
// merch_products.theme CHECK constraint.
