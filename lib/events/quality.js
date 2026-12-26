// How sure are we, and is it for the people who use Purday? Pure. Two separate questions:
//   confidence  what the source establishes: a grade with its reasons, never shown to visitors
//   audience    a real event can still be the wrong thing to suggest (a trade fair, a seminar)
import { fold, tradeOnly } from './listing.js';

const ACADEMIC = /\b(colloque|seminaire|symposium|congres|congress|conference (nationale|internationale)|national conference|international conference|workshop|webinaire|webinar|journees? (d.etude|scientifique|nationale)|soutenance|call for papers|appel a (communication|projet|candidature)s?|hackathon|recrutement|formation|leadership|ict|call for applications|competition|masterclass professionnelle|sciences?|scientific|biotechnolog\w*|didactique|universitaire)\b|ملتقى|ندوه|ندوة|مؤتمر|موتمر|الجامعيه|الجامعية|دوره تكوين|دورة تكوين/;
const BUNDLE = /^(programme|program|برنامج)\b|\bprogramme (culturel|du mois|des vacances|de decembre|de janvier)/;
// "théâtre professionnel" and "arts plastiques" are for everyone, whatever the trade words say
const ARTS = /theatr|arts plastiques|peinture|artisanat|costume|musique|cinema|livre|poesie|photograph/;
export function audienceOf(x) {
  if (x.specialist) return 'academic'; // its own page says it is for researchers or the trade
  const t = fold(x.title);
  if (x.online) return 'online'; if (x.abroad) return 'abroad';
  if (x.film) return 'film'; // real, but it belongs with cinema programmes, not one-off events
  if (ARTS.test(t) && !BUNDLE.test(t)) return ACADEMIC.test(t) && !/festival|exposition|concert|spectacle/.test(t) ? 'academic' : null;
  if (tradeOnly(x.title) || /\b(salon|expo\w*|foire|fair|exhibition)\b.*\b(professionnel\w*|btp|banques?|assurances?|agricol\w*|energies?|industrie\w*|pharmac\w*|cosmeti\w*|medica\w*|dentaire|emploi|recrutement|immobilier|export)\b/.test(t)) return 'trade';
  if (ACADEMIC.test(t)) return 'academic'; if (BUNDLE.test(t) && (x.days ?? 1) > 16) return 'programme'; // a month's leaflet, not one occasion
  return null;
}

const COST = { conflict: 0.4, time_conflict: 0.4, date_conflict: 0.4, possible_duplicate: 0.4, year_from_weekday: 0.35, date_only_on_list: 0.25, detail_unreachable: 0.2, not_opened: 0.2, town_unclear: 0.25, destination_unclear: 0.35, long_run: 0.15, moved_from: 0.1, over: 0.5 };
export function confidenceOf(x) {
  let c = { structured: 0.95, page: 0.85, post: 0.85, listing: 0.65 }[x.evidence] ?? 0.4; const why = [x.evidence];
  for (const n of x.notes ?? []) { const k = n.split(':')[0]; if (COST[k]) { c -= COST[k]; why.push(k); } }
  if (x.also_seen?.length) { c += 0.1; why.push('seen_elsewhere'); }
  // Whatever is still open after reading the item's own page is for a person, however good the rest.
  if (x.problems?.length) { c = Math.min(c, 0.5); why.push(...x.problems); }
  c = Math.round(Math.max(0, Math.min(1, c)) * 100) / 100;
  return { confidence: c, level: c >= 0.8 ? 'high' : c >= 0.55 ? 'medium' : 'low', reasons: why };
}
// A post is always for a person: it is one side's word. Good enough to go live without a person, when the owner has allowed that.
export const canPublishAlone = (x) => x.level === 'high' && x.evidence !== 'post' && !!x.read_at && !(x.problems ?? []).length && !x.audience && x.event_status === 'scheduled' && x.verdict === 'new' && !(x.notes ?? []).some((n) => COST[n.split(':')[0]]);
