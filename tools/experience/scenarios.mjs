// A library of situations people are really in, each different in who, why, where, when, money or a limit
// that changes the right answer. Written by us as structure, not collected from anyone. Deterministic.
export const WHERE = { algiers: null, 'alger-centre': [36.7725, 3.0588], hydra: [36.7447, 3.0306], casbah: [36.7853, 3.0603], 'bab-el-oued': [36.7917, 3.0508], 'el-biar': [36.7686, 3.0303], kouba: [36.7286, 3.0858], sablettes: [36.7497, 3.0905], 'bab-ezzouar': [36.7203, 3.1836], cheraga: [36.7672, 2.9583], oran: 'city', constantine: 'city', annaba: 'city', bejaia: 'city', tlemcen: 'city', tipaza: 'city', tizi_ouzou: 'city', setif: 'city', boumerdes: 'city' };
export const WHEN = { 'saturday morning, all day': ['2027-01-09', '10:00', 8], 'friday afternoon': ['2027-01-08', '14:00', 5], 'thursday evening': ['2027-01-07', '18:30', 5], 'tuesday late evening': ['2027-01-05', '21:00', 3], 'sunday noon, short': ['2027-01-10', '12:00', 3], 'saturday, long day': ['2027-01-09', '10:00', 12] };
// req: what the person would choose in the form. want: what a good answer has at least one of. not: what spoils it.
export const WHY = {
  'first date': { req: { who: 'date', occasion: 'first_date', people: 2 }, want: 'view sea garden art terrace rooftop historic coffee', days: 'short', money: [1500, 3000, 10000] },
  'romantic day for two': { req: { who: 'date', people: 2 }, want: 'view sea garden art terrace rooftop live_music historic make show', money: [3000, 6000, 10000] },
  'anniversary dinner out': { req: { who: 'date', occasion: 'celebration', people: 2 }, want: 'view sea rooftop live_music terrace show historic garden', money: [5000, 10000, null] },
  'birthday with friends': { req: { who: 'friends', occasion: 'birthday', people: 8 }, want: 'play make show live_music rooftop bowling', money: [2000, 5000, 10000] },
  "partner's birthday": { req: { who: 'date', occasion: 'birthday', people: 2 }, want: 'play make show live_music rooftop view sea', money: [3000, 6000, 10000] },
  "child's birthday": { req: { who: 'family', occasion: 'birthday', people: 6 }, want: 'kids play garden nature sea make', days: 'day', money: [1500, 3000, 5000] },
  'family with small children': { req: { who: 'family', people: 4 }, want: 'kids garden nature sea', days: 'day', money: [1000, 2000, 4000] },
  'friends with nothing planned': { req: { who: 'friends', people: 4 }, want: 'play sea nature show view bowling lounge', money: [1000, 3000, 6000] },
  'a night out with friends': { req: { who: 'friends', vibe: 'nightlife', people: 4 }, want: 'night', days: 'night', money: [3000, 6000, null] },
  'alone, to think and look': { req: { who: 'solo', people: 1 }, want: 'art historic garden view sea nature walk', money: [800, 2000, 5000] },
  'visitors, first time here': { req: { occasion: 'visitors', people: 2 }, want: 'notable historic view', days: 'day', money: [2000, 5000, 10000] },
  'students, little money': { req: { who: 'friends', people: 3 }, want: 'play sea nature show view garden historic art walk', money: [500, 800, 1200] },
  'something special, money no issue': { req: { who: 'date', occasion: 'celebration', people: 2 }, want: 'view sea rooftop live_music terrace show historic garden', fine: true, money: [20000, null, 30000] },
  'culture day': { req: { vibe: 'culture', people: 2 }, want: 'art historic show notable', days: 'day', money: [1000, 3000, 5000] },
  'good food first': { req: { vibe: 'foodie', people: 2 }, want: 'meal', money: [1500, 3000, 8000] },
  'outside, moving': { req: { who: 'friends', vibe: 'outdoors', people: 4 }, want: 'nature sea view garden', days: 'day', money: [1000, 2500, 5000] },
  'slow and quiet': { req: { vibe: 'chill', people: 2 }, want: 'garden sea view nature art coffee', money: [1000, 2000, 4000] },
  'no idea, surprise me': { req: { people: 2 }, want: 'view sea garden art historic play show nature make notable', money: [1500, 3000, 8000] },
  'beautiful places to photograph': { req: { who: 'solo', people: 1 }, want: 'view sea historic garden art nature', days: 'day', money: [1000, 3000, 5000] },
};
const LIMITS = ['none', 'on foot', 'none', 'rain'];
export function plans() {
  const out = []; let i = 0; for (const [why, w] of Object.entries(WHY)) for (const where of Object.keys(WHERE)) for (const [when, [date, start, hours]] of Object.entries(WHEN)) {
    const night = start >= '18:00'; const late = start >= '21:00'; if (w.days === 'day' && night) continue; if (w.days === 'night' && !night) continue; if (w.days === 'short' && hours > 5) continue; if (late && ['family', 'solo'].includes(w.req.who)) continue; if (/dinner/.test(why) && when === 'sunday noon, short') continue;
    i += 1; let limit = LIMITS[i % 4]; if (limit === 'rain' && /outside|photograph/.test(why)) limit = 'none'; const budget = w.money[i % w.money.length]; const c = WHERE[where];
    const near = Array.isArray(c) ? { lat: c[0], lng: c[1] } : null;
    out.push({ id: `s${i}`, why, where, when, budget, limit, want: w.want.split(' '), fine: !!w.fine, req: { market: 'DZ', date, start, hours, budget: budget ?? 1e7, ...w.req, ...(near ? { near } : { city: c === 'city' ? where : 'algiers' }), ...(limit === 'on foot' ? { walk: true } : {}), ...(limit === 'rain' ? { indoor: true } : {}) } });
  } return out;
}
// Questions with a list for an answer: "where is there…", asked in a city at an hour.
export function lists() {
  const out = []; const K = ['tonight', 'date', 'atmosphere', 'birthday', 'friends', 'scenic', 'travel', 'gems']; let i = 0;
  for (const k of K) for (const where of ['algiers', 'oran', 'constantine', 'annaba', 'bejaia', 'tlemcen', 'tipaza', 'tizi_ouzou', 'setif', 'boumerdes']) for (const h of k === 'tonight' ? [19, 22, 0] : [19]) { i += 1; out.push({ id: `l${i}`, k, where, h }); } return out;
}
if (process.argv[1]?.endsWith('scenarios.mjs')) { const p = plans(); const l = lists(); console.log(p.length, 'plans', l.length, 'lists', new Set(p.map((x) => JSON.stringify([x.why, x.where, x.when, x.budget, x.limit]))).size, 'distinct'); for (const f of ['why', 'where', 'when', 'limit']) { const n = {}; p.forEach((x) => (n[x[f]] = (n[x[f]] ?? 0) + 1)); console.log(f, n); } }
