import { supabase } from '../supabase';

// The Passport — how a person explores, rather than how many people follow them. Every
// number comes from the explorer_passport RPC (the DB keeps the longer name; "explorer"
// is still the domain term there, alongside explorer_credits), which derives it from
// real rows: posts, reviews, answers, public trips, trip rosters. Nothing here is
// self-declared, and nothing is invented client-side: if the RPC has no data to back a
// stat, the passport reports zero and the UI hides that line entirely.

const EMPTY = {
  experiences: 0, verified: 0, reviews: 0, answers: 0, helpful: 0,
  blueprints: 0, clones: 0, outings: 0, credits: 0,
  cities: [], categories: [], streakWeeks: 0, since: null, level: 1,
  unlocks: { chat: false, groups: false, meetups: false },
  isPrivate: false,
};

export async function fetchPassport(userId) {
  if (!userId) return EMPTY;
  // explorer_passport_visible, not explorer_passport. The raw function was granted to
  // anon for ANY user id, so a stranger could read anyone's cities, categories, streak
  // and level from their uuid alone — regardless of that person's profile_visibility
  // setting. The wrapper answers with a `private` marker instead, and your own passport
  // is always readable, so the Profile tab is unaffected.
  const { data, error } = await supabase.rpc('explorer_passport_visible', { p_user: userId });
  if (error) throw error;
  if (!data) return EMPTY;
  // A closed profile: the UI renders a locked card rather than a grid of blanks, which
  // would read as "this person has done nothing" instead of "this is not yours to see".
  if (data.private) return { ...EMPTY, isPrivate: true };
  return {
    experiences: data.experiences ?? 0,
    verified: data.verified ?? 0,
    reviews: data.reviews ?? 0,
    answers: data.answers ?? 0,
    helpful: data.helpful ?? 0,
    blueprints: data.blueprints ?? 0,
    clones: data.clones ?? 0,
    outings: data.outings ?? 0,
    credits: data.credits ?? 0,
    cities: Array.isArray(data.cities) ? data.cities.filter(Boolean) : [],
    categories: Array.isArray(data.categories) ? data.categories.filter(Boolean) : [],
    streakWeeks: data.streak_weeks ?? 0,
    since: data.since ?? null,
    level: data.level ?? 1,
    unlocks: {
      chat: !!data.unlocks?.chat,
      groups: !!data.unlocks?.groups,
      meetups: !!data.unlocks?.meetups,
    },
  };
}

export { EMPTY as EMPTY_PASSPORT };
