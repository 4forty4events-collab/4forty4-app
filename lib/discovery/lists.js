// The lists of places Discover opens with "View all": one definition for the shelf and for the
// page behind it, so both always show the same places in the same order. Pure.
import { createQuery } from './query';
import { getSeason } from './seasons';
import { cityOf, reachOf } from '../places/cities';

// Somewhere to discover. A place to sleep, a travel agency or an unsorted listing is not a hidden gem.
export const GEM_CATEGORIES = ['restaurant', 'cafe', 'culture', 'tourism', 'outdoor', 'entertainment', 'sports', 'wellness', 'shopping', 'nightlife'];
export const CATEGORIES = [...GEM_CATEGORIES, 'hotel', 'travel'];
export const LISTS = {
  loved: { sort: 'trending', title: 'home.loved', note: 'home.lovedB' },
  outdoor: { categories: ['outdoor'], sort: 'trending', title: 'home.outdoor' },
  culture: { categories: ['culture', 'tourism'], sort: 'trending', title: 'home.culture' },
  fun: { categories: ['entertainment', 'sports'], sort: 'trending', title: 'home.fun' },
  gems: { categories: GEM_CATEGORIES, sort: 'gems', title: 'discover.hiddenGems', note: 'discover.underrated' },
  season: { sort: 'rating', season: true },
};
export const SORTS = ['known', 'rating', 'distance', 'new'];
const SQL = { known: 'trending', rating: 'rating', distance: 'distance', new: 'recent' };

// A list by its address: a named one, or `kind-<category>`. Anything else is the best known places.
export function listOf(key, market) {
  const l = LISTS[key]; if (l) { const s = l.season ? getSeason(market) : null; return { key, ...l, ...(s ? { categories: s.categories, title: `discover.${s.key}`, note: `discover.${s.key}Sub` } : {}) }; }
  // A city is a list too: everything within its reach, the best described first.
  const city = cityOf(String(key ?? '').replace(/^city-/, '')); if (city && String(key).startsWith('city-')) return { key, city, sort: 'trending', title: `city.${city.key}`, note: 'cities.note' };
  const cat = String(key ?? '').replace(/^kind-/, ''); return CATEGORIES.includes(cat) ? { key: `kind-${cat}`, categories: [cat], sort: 'trending', title: `now.c_${cat}` } : { key: 'loved', ...LISTS.loved };
}
export function listQuery(list, { market, category = null, sort = null, coords = null, limit = 24 }) {
  const by = sort === 'distance' && !coords ? null : SQL[sort]; const categories = category && (!list.categories || list.categories.includes(category)) ? [category] : list.categories ?? null;
  return createQuery({ market, categories, kinds: ['venue'], sort: by ?? list.sort, limit, near: list.city ? { lat: reachOf(list.city).lat, lng: reachOf(list.city).lng, radiusM: reachOf(list.city).km * 1000, place: true } : by === 'distance' ? { ...coords, radiusM: null } : null });
}
