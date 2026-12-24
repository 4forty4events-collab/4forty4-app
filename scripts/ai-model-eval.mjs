// Compare LLMs on Purday's one real LLM task: narrating an outing that the deterministic
// selector has ALREADY chosen (coordination-ai-curator's narrateLLM). The model never picks
// places, so the eval measures what it can get wrong: dropping or renaming a chosen place,
// mentioning a place that was not chosen, breaking the JSON/length contract, latency, cost.
//
//   OPENROUTER_API_KEY=... node scripts/ai-model-eval.mjs [cases=12] [runs=2]
//   EVAL_MODELS="anthropic/claude-haiku-4.5,openai/gpt-5-mini,google/gemini-2.5-flash"
//
// Needs EXPO_PUBLIC_SUPABASE_URL + EXPO_PUBLIC_SUPABASE_ANON_KEY (public catalogue read).
// Writes tools/discovery/data/eval/ai-models-<date>.json (gitignored: holds venue names).
// Spend: cases x runs x models short calls (~600 tokens each); 12x2x3 is well under $0.10.
import fs from 'node:fs';
import path from 'node:path';

const KEY = process.env.OPENROUTER_API_KEY;
const SB = process.env.EXPO_PUBLIC_SUPABASE_URL;
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!KEY || !SB || !ANON) {
  console.error('needs OPENROUTER_API_KEY, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY');
  process.exit(2);
}
const CASES = Number(process.argv[2] || 12);
const RUNS = Number(process.argv[3] || 2);
const MODELS = (process.env.EVAL_MODELS || 'anthropic/claude-haiku-4.5,openai/gpt-5-mini,google/gemini-2.5-flash').split(',').map((s) => s.trim()).filter(Boolean);

// Same system prompt as the production curator (supabase/functions/coordination-ai-curator).
const SYSTEM = `You are a warm, sharp local fixer in Algiers, talking to a group of friends
who are planning an outing together.

You will be given a SELECTION: an ordered list of real places already chosen for this
group, each with a name, category, rating and a short description. Your ONLY job is to
narrate that selection in your fixer voice.

Hard rules:
- Talk ONLY about the places in the SELECTION. Never invent, add, drop, or rename a
  place, and never mention anything that is not in the list.
- Never comment on whether a place exists, never say you could not find something, and
  never apologize. Every place is real and already chosen for them.
- Be specific: tie each place to the group's stated vibe using its name and
  description. If there are several stops, narrate them as one flowing plan.
- 2 to 3 sentences total. No lists, no markdown, no emojis, no headings.

Return ONE JSON object and nothing else, no code fences:
{ "message": string }`;

const ASKS = [
  ['a chill afternoon with good coffee', ['cafe', 'park', 'dessert']],
  ['date night, something a bit special', ['restaurant', 'lounge', 'dessert']],
  ['culture day with the cousins', ['museum', 'culture', 'cafe']],
  ['cheap fun with friends', ['arcade', 'cafe', 'restaurant']],
  ['family day out with kids', ['park', 'restaurant', 'dessert']],
  ['a walk by the sea then dinner', ['beach', 'park', 'restaurant']],
];

const get = async (q) => {
  const r = await fetch(`${SB}/rest/v1/venues?${q}`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
  if (!r.ok) throw new Error(`catalogue ${r.status}`);
  return r.json();
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// A chosen place counts as named when its distinctive words appear in the message.
const named = (msg, name) => {
  const m = ` ${norm(msg)} `;
  const words = norm(name).split(' ').filter((w) => w.length > 2 && !['the', 'cafe', 'restaurant', 'les', 'des', 'and', 'bar'].includes(w));
  if (!words.length) return m.includes(` ${norm(name)} `);
  return words.filter((w) => m.includes(` ${w} `)).length >= Math.ceil(words.length / 2);
};

async function buildCases() {
  const cols = 'select=id,name,category,rating,review_count,description&is_stub=eq.false&market=eq.DZ&review_count=gte.20&order=review_count.desc&limit=60';
  const out = [];
  for (let i = 0; out.length < CASES; i++) {
    const [ask, cats] = ASKS[i % ASKS.length];
    const stops = [];
    for (const c of cats) {
      const rows = await get(`${cols}&category=eq.${c}`);
      const pick = rows.filter((r) => !stops.some((s) => s.id === r.id))[(i * 7 + stops.length * 3) % Math.max(1, rows.length)];
      if (pick) stops.push(pick);
    }
    if (stops.length >= 2) out.push({ ask, stops });
    if (i > CASES * 4) break;
  }
  return out;
}

async function call(model, user) {
  const t0 = Date.now();
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model, response_format: { type: 'json_object' }, usage: { include: true }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] }),
    });
    const ms = Date.now() - t0;
    if (!r.ok) return { ok: false, ms, error: `http ${r.status}` };
    const d = await r.json();
    const raw = String(d.choices?.[0]?.message?.content ?? '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    let message = null;
    try { message = String(JSON.parse(raw).message || '').trim() || null; } catch { /* invalid json */ }
    return { ok: true, ms, message, raw: message ? undefined : raw.slice(0, 300), cost: d.usage?.cost ?? null, tokens: d.usage?.total_tokens ?? null };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: String(e.message || e) };
  }
}

const cases = await buildCases();
// Names that must NOT appear: other well-known catalogue places (a cheap invention check).
const others = (await get('select=name&is_stub=eq.false&market=eq.DZ&review_count=gte.200&limit=300')).map((r) => r.name);
const results = [];
for (const model of MODELS) {
  const rows = [];
  for (const c of cases) {
    const sel = c.stops.map((s, i) => `${i + 1}. "${s.name}" | ${s.category} | rating ${s.rating ?? 'unrated'}${s.review_count ? ` from ${s.review_count} reviews` : ''} | ${(s.description || '').slice(0, 200) || '(no description)'}`).join('\n');
    const user = `Group ask: "${c.ask}"\n\nSELECTION (narrate ONLY these, in order):\n${sel}`;
    for (let k = 0; k < RUNS; k++) {
      const r = await call(model, user);
      const msg = r.message || '';
      const sentences = msg ? (msg.match(/[^.!?]+[.!?]+/g) || [msg]).length : 0;
      const covered = c.stops.filter((s) => named(msg, s.name)).length;
      const foreign = others.filter((n) => !c.stops.some((s) => s.name === n) && norm(n).length > 6 && named(msg, n) && !c.stops.some((s) => named(n, s.name)));
      rows.push({ ask: c.ask, ok: r.ok, ms: r.ms, error: r.error, json: !!r.message, sentences, covered, of: c.stops.length, foreign, cost: r.cost, tokens: r.tokens, message: msg });
    }
  }
  const okRows = rows.filter((x) => x.json);
  const lat = okRows.map((x) => x.ms).sort((a, b) => a - b);
  const pct = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : null);
  const summary = {
    model,
    calls: rows.length,
    reliability: +(okRows.length / rows.length).toFixed(3),
    allPlacesNamed: +(okRows.filter((x) => x.covered === x.of).length / Math.max(1, okRows.length)).toFixed(3),
    inventedPlace: okRows.filter((x) => x.foreign.length).length,
    lengthContract: +(okRows.filter((x) => x.sentences >= 2 && x.sentences <= 3).length / Math.max(1, okRows.length)).toFixed(3),
    p50ms: pct(0.5),
    p90ms: pct(0.9),
    costPerCallUsd: okRows.length && okRows.every((x) => x.cost != null) ? +(okRows.reduce((a, x) => a + x.cost, 0) / okRows.length).toFixed(6) : null,
  };
  console.log(JSON.stringify(summary));
  results.push({ summary, rows });
}
const dir = path.join('tools', 'discovery', 'data', 'eval');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `ai-models-${new Date().toISOString().slice(0, 10)}.json`);
fs.writeFileSync(file, JSON.stringify({ cases, results }, null, 1));
console.log('wrote', file);
