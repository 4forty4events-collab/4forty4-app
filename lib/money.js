// Money, once. Used by PlanIt estimates (display only — nothing here moves money).
//
// toMinor/fromMinor exist for any future amount that must be exact (integer minor units,
// ISO 4217 exponents). There is no server-side mirror of this table yet; if one is added,
// keep the two in sync. Display rounding is separate: DZD is ISO-exponent 2 but nobody prices a coffee in
// centimes, so it displays with 0 decimals.

export const CURRENCY_EXPONENT = {
  DZD: 2, USD: 2, EUR: 2, GBP: 2, ZAR: 2, ZWG: 2, MAD: 2, TND: 3, JPY: 0, KWD: 3, BHD: 3,
};
const DISPLAY_DECIMALS = { DZD: 0, ZWG: 0, JPY: 0 };

export function exponentOf(currency) {
  return CURRENCY_EXPONENT[String(currency ?? '').toUpperCase()] ?? 2;
}

export function toMinor(amount, currency) {
  if (amount == null || !Number.isFinite(Number(amount))) return null;
  return Math.round(Number(amount) * 10 ** exponentOf(currency));
}

export function fromMinor(minor, currency) {
  if (minor == null || !Number.isFinite(Number(minor))) return null;
  return Number(minor) / 10 ** exponentOf(currency);
}

export function formatMoney(amount, currency) {
  if (amount == null || !Number.isFinite(Number(amount))) return null;
  const cur = String(currency ?? '').toUpperCase();
  const d = DISPLAY_DECIMALS[cur] ?? exponentOf(cur);
  const n = Number(amount).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  return cur ? `${n} ${cur}` : n;
}

export function formatMinor(minor, currency) {
  return formatMoney(fromMinor(minor, currency), currency);
}

// A signed difference for comparisons: "Save 500 DZD" / "+300 DZD".
export function formatDelta(delta, currency) {
  if (delta == null || !Number.isFinite(delta)) return null;
  if (delta === 0) return 'Same price';
  return delta < 0 ? `Save ${formatMoney(-delta, currency)}` : `+${formatMoney(delta, currency)}`;
}
