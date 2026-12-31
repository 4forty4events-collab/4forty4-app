// What each occasion asks of a day. Pure data, read by lib/occasion/compose.
//
// want    how much a trait is worth for this occasion (0..1)
// not     what never belongs, however near or open it is
// dine    what a meal must be: 'fine' refuses fast food and thinly rated places; 'easy' doesn't
// most    the most stops by hours available: fewer, longer stops are the point
// linger  how much longer than usual one stays
// golden  keep the hour before sunset for the best view
// pause   a café between two things     after  something after dinner, only if it is really something
// heart   what the day is built around, best first
const NEVER_NICE = ['dull', 'solemn', 'plain'];
export const PROFILES = {
  date: { want: { view: 1, sea: 0.85, garden: 0.9, nature: 0.6, historic: 0.6, art: 0.5, show: 0.6, make: 0.7, walk: 0.5, play: 0.2, notable: 0.5, terrace: 0.5 }, not: [...NEVER_NICE, 'kids', 'worship', 'smoke'], noCats: ['shopping', 'sports', 'wellness'], dine: 'fine', most: { 3: 2, 5: 3, 8: 4, 12: 5 }, linger: 1.35, golden: true, pause: true, after: true, heart: ['garden', 'historic', 'art', 'make', 'sea', 'view'] },
  first_date: { want: { view: 0.9, sea: 0.9, garden: 1, art: 0.8, walk: 0.7, historic: 0.5, notable: 0.4, terrace: 0.6 }, not: [...NEVER_NICE, 'kids', 'worship', 'smoke'], noCats: ['shopping', 'sports', 'wellness', 'nightlife', 'entertainment'], dine: 'fine', most: { 3: 2, 5: 3, 8: 3, 12: 3 }, linger: 1.1, golden: true, pause: 'first', after: false, heart: ['garden', 'art', 'sea', 'view'] },
  birthday: { want: { play: 1, night: 0.6, show: 0.9, view: 0.7, sea: 0.5, make: 0.8, garden: 0.2, notable: 0.3, art: 0.2, historic: 0.1 }, not: [...NEVER_NICE, 'worship', 'kids'], noCats: ['shopping', 'wellness'], dine: 'fine', most: { 3: 2, 5: 3, 8: 3, 12: 4 }, linger: 1.2, golden: false, pause: true, after: true, heart: ['play', 'make', 'show', 'view'] },
  celebration: { want: { view: 1, night: 0.6, show: 0.9, sea: 0.7, historic: 0.4, garden: 0.5, notable: 0.5, terrace: 0.6, make: 0.4 }, not: [...NEVER_NICE, 'kids', 'worship', 'smoke'], noCats: ['shopping', 'sports'], dine: 'fine', most: { 3: 2, 5: 3, 8: 4, 12: 4 }, linger: 1.35, golden: true, pause: false, after: true, heart: ['view', 'show', 'historic', 'sea'] },
  family: { want: { kids: 1, garden: 0.9, nature: 0.8, sea: 0.7, historic: 0.35, art: 0.35, play: 0.5, make: 0.7, notable: 0.3, walk: 0.3 }, not: ['dull', 'solemn', 'plain', 'worship', 'smoke'], noCats: ['shopping', 'nightlife', 'wellness', 'sports'], dine: 'easy', most: { 3: 2, 5: 3, 8: 4, 12: 4 }, linger: 1.3, golden: false, pause: false, after: false, heart: ['kids', 'nature', 'garden', 'sea', 'art'] },
  friends: { want: { play: 1, night: 0.6, sea: 0.8, show: 0.7, view: 0.6, nature: 0.6, notable: 0.3, historic: 0.3, art: 0.25, garden: 0.2, make: 0.5 }, not: ['dull', 'solemn', 'plain', 'worship', 'kids'], noCats: ['shopping', 'wellness'], dine: 'easy', most: { 3: 2, 5: 3, 8: 4, 12: 5 }, linger: 1.1, golden: true, pause: true, after: true, heart: ['play', 'sea', 'nature', 'show'] },
  // Nobody named and nothing to mark: a good day out, whoever comes.
  everyday: { want: { view: 0.8, sea: 0.7, garden: 0.7, nature: 0.6, historic: 0.8, art: 0.7, show: 0.5, make: 0.6, play: 0.4, notable: 0.7, walk: 0.4, terrace: 0.4, local_food: 0.4 }, not: [...NEVER_NICE, 'kids', 'worship', 'smoke'], noCats: ['shopping', 'sports', 'wellness'], dine: 'easy', most: { 3: 2, 5: 3, 8: 4, 12: 5 }, linger: 1.1, golden: true, pause: true, after: true, heart: ['historic', 'art', 'garden', 'sea', 'nature'] },
  // A night out: dinner, then somewhere made for the night.
  night: { want: { night: 1, show: 0.9, play: 0.6, view: 0.4, terrace: 0.3 }, not: [...NEVER_NICE, 'kids', 'worship'], noCats: ['shopping', 'wellness', 'culture', 'outdoor', 'tourism'], dine: 'easy', most: { 3: 2, 5: 3, 8: 4, 12: 4 }, linger: 1.2, golden: false, pause: false, after: 'must', heart: ['night', 'show', 'play'] },
  solo: { want: { art: 1, historic: 0.8, garden: 0.8, view: 0.8, walk: 0.7, sea: 0.7, nature: 0.7, notable: 0.5, make: 0.4 }, not: [...NEVER_NICE, 'kids', 'worship', 'smoke'], noCats: ['shopping', 'nightlife', 'sports', 'entertainment', 'wellness'], dine: 'easy', most: { 3: 2, 5: 3, 8: 4, 12: 5 }, linger: 1.15, golden: true, pause: true, after: false, heart: ['art', 'historic', 'garden', 'nature'] },
  visitors: { want: { notable: 1, historic: 1, view: 0.8, art: 0.7, make: 0.7, local_food: 0.7, sea: 0.5, garden: 0.5, nature: 0.6, walk: 0.5 }, not: ['dull', 'plain', 'smoke'], noCats: ['shopping', 'nightlife', 'sports', 'entertainment', 'wellness'], dine: 'fine', most: { 3: 2, 5: 3, 8: 5, 12: 6 }, linger: 1.1, golden: true, pause: true, after: false, heart: ['historic', 'notable', 'art'] },
};
// The mood asked for on top of it: it tilts what is wanted, it does not replace the occasion.
export const MOODS = {
  culture: { historic: 0.5, art: 0.5, show: 0.3 }, outdoors: { nature: 0.7, sea: 0.4, garden: 0.3, walk: 0.3, art: -0.4, historic: -0.1 }, chill: { garden: 0.3, sea: 0.3, view: 0.2, play: -0.5 }, foodie: { local_food: 0.6, terrace: 0.3 }, nightlife: { show: 0.5, night: 0.6 },
};
const CHILL = { want: { garden: 1, sea: 0.9, view: 0.8, nature: 0.7, walk: 0.5, art: 0.4, terrace: 0.5 }, not: [...NEVER_NICE, 'kids', 'worship', 'smoke'], noCats: ['shopping', 'sports', 'nightlife', 'entertainment'], dine: 'easy', most: { 3: 2, 5: 2, 8: 3, 12: 4 }, linger: 1.5, golden: true, pause: 'first', after: false, heart: ['garden', 'sea', 'nature', 'view'] };
const OUT = { want: { nature: 1, sea: 0.7, view: 0.7, walk: 0.6, garden: 0.4, play: 0.4, notable: 0.2 }, not: ['dull', 'solemn', 'plain', 'kids', 'worship', 'smoke'], noCats: ['shopping', 'nightlife', 'wellness', 'culture'], dine: 'easy', most: { 3: 1, 5: 2, 8: 3, 12: 4 }, linger: 1.8, golden: true, pause: false, after: false, heart: ['nature', 'sea', 'play'] };
// Nobody named, in another city: a day there is about the city itself.
export function profileFor({ who = null, occasion = null, vibe = 'surprise', centre = null } = {}) {
  const away = !!centre?.key && centre.key !== 'algiers' && !['chill', 'outdoors', 'nightlife'].includes(vibe);
  const key = PROFILES[occasion] ? occasion : PROFILES[who] ? who : away ? 'visitors' : 'everyday';
  const base = vibe === 'nightlife' && who !== 'family' ? PROFILES.night : vibe === 'outdoors' && !PROFILES[occasion] && ['friends', 'solo'].includes(who) ? OUT : key && key !== 'everyday' ? PROFILES[key] : vibe === 'chill' ? CHILL : vibe === 'outdoors' ? OUT : PROFILES.everyday;
  const want = { ...base.want }; if (key) for (const [k, n] of Object.entries(MOODS[vibe] ?? {})) want[k] = Math.max(0, Math.min(1.2, (want[k] ?? 0) + n));
  // Children come along to a birthday or a celebration when a family asks.
  const p = { ...base, want, key: base === PROFILES.night ? 'night' : key === 'everyday' && ['chill', 'outdoors'].includes(vibe) ? vibe : key }; if (vibe === 'foodie') { p.table = true; if (p.dine === 'easy') p.dine = 'fine'; } if (who === 'family' && key !== 'family') { p.not = [...p.not.filter((x) => x !== 'kids'), 'smoke']; p.want.kids = 0.8; p.noCats = [...p.noCats, 'nightlife']; }
  return p;
}
