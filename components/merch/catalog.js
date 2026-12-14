// TOZVINZWISISA — 4Forty4's official streetwear capsule.
//
// There is deliberately NO card gateway or Stripe: checkout shows LOCAL manual-payment
// instructions only (CCP for Algeria, EcoCash for Zimbabwe), records the order in
// merch_orders for the admin to reconcile, and fulfilment is by local courier /
// livraison. Products come only from the admin-managed merch_products table. Account details are NOT in code: an admin enters them in Merch Manager
// (merch_payment table). Until a region's details are entered, its checkout says so and
// takes no orders — a buyer is never shown an account that isn't real.

import { colors } from '../../lib/theme';

export const BRAND = 'TOZVINZWISISA';
export const PROCEEDS_TAG = 'All proceeds directly fund 4Forty4 platform engineering & servers.';

// Per-market money + fulfilment context. market comes from useMarket() ('DZ' | 'ZW').
export const MARKETS = {
  DZ: { country: 'Algeria', currency: 'DA', method: 'CCP', courier: 'livraison' },
  ZW: { country: 'Zimbabwe', currency: 'US$', method: 'EcoCash', courier: 'courier delivery' },
};

export { PAYMENT, isPlaceholderValue, configuredPayment } from './paymentConfig';

export const THEMES = {
  ember: { tint: ['#F0A968', '#7A2E12'], glow: colors.accent },
  sea: { tint: ['#5FB4D6', '#0E2338'], glow: colors.accent2 },
  gold: { tint: ['#F3C368', '#5A3A0A'], glow: colors.star },
};
export const THEME_KEYS = ['ember', 'sea', 'gold'];
export const THEME_LABELS = { ember: 'Ember', sea: 'Sea', gold: 'Gold' };

// Offerable sizes, in display order. A product stores `sizes` = [{ size, soldOut }]; an
// empty array means one-size / no size choice (e.g. a cap).
export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

// The in-stock size codes for a product (drops sold-out ones).
export function availableSizes(sizes) {
  return (sizes ?? []).filter((s) => s && !s.soldOut).map((s) => s.size);
}
// A product is fully sold out only when it HAS sizes and every one is sold out.
export function isSoldOut(product) {
  const sizes = product?.sizes ?? [];
  return sizes.length > 0 && sizes.every((s) => s.soldOut);
}

// Direct-support tip tiers, per market currency.
export const TIPS = {
  DZ: [500, 1000, 2500],
  ZW: [2, 5, 10],
};

function group(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); // 3200 -> "3 200"
}

// A raw amount in the market's currency -> display string (e.g. "3 200 DA" / "US$22").
export function formatAmount(value, market) {
  const m = MARKETS[market] ?? MARKETS.DZ;
  return market === 'ZW' ? `${m.currency}${value}` : `${group(value)} ${m.currency}`;
}

// A product's price in the market's currency -> display string.
export function formatPrice(price, market) {
  return formatAmount(market === 'ZW' ? price.USD : price.DZD, market);
}
