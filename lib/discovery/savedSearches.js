import AsyncStorage from '@react-native-async-storage/async-storage';

// Saved searches — a named term + its filters the user can re-run in one tap. Local
// (device-only, no account), mirroring recentSearches so the search UI stays a thin
// presentation layer. Dedup is by (term + filters) so re-saving the same search
// just moves it to the top.
const KEY = 'discovery.savedSearches';
const MAX = 20;

const sig = (term, filters) => JSON.stringify({ t: (term ?? '').trim().toLowerCase(), f: filters ?? {} });

export async function getSavedSearches() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// intent / area (Search 3): what-you're-after chip and neighbourhood, kept with the search.
export async function saveSearch({ term, filters, intent = null, area = null }) {
  const entry = { id: `${Date.now()}`, term: (term ?? '').trim(), filters: filters ?? {}, intent, area };
  const full = (x) => `${sig(x.term, x.filters)}|${x.intent ?? ''}|${x.area ?? ''}`;
  try {
    const cur = await getSavedSearches();
    const s = full(entry);
    const next = [entry, ...cur.filter((x) => full(x) !== s)].slice(0, MAX);
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return entry;
  } catch {
    return null;
  }
}

export async function removeSavedSearch(id) {
  try {
    const cur = await getSavedSearches();
    await AsyncStorage.setItem(KEY, JSON.stringify(cur.filter((x) => x.id !== id)));
  } catch {
    /* non-fatal */
  }
}
