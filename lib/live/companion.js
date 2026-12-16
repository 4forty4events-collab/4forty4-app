import { hoursStatus } from './venueHours';
import { formatDistance, walkMinutes } from '../geo';

// The live companion.
//
// This is RULE-BASED, not a model, and that is a deliberate choice rather than a
// shortcut. Every line it can say is derived from something we actually know: your
// distance to the next stop, the venue's published hours, the time you said you'd be
// there, and the pace you have actually been keeping. Nothing is generated, so nothing
// can be invented — it cannot tell you a place is quiet, or busy, or lovely at sunset,
// because we do not know any of those things. (Design Bible §14: never invent a place,
// a price, an opening time or an availability check.)
//
// It also cannot spam, structurally: it returns AT MOST ONE message, the highest-priority
// one that currently applies. There is no queue to back up.

const P = {
  ARRIVED: 100,       // you are standing at the stop and haven't checked in
  CLOSING_SOON: 90,   // time-critical and actionable
  CLOSED_NOW: 85,
  RUNNING_LATE: 70,
  APPROACHING: 60,
  AHEAD: 40,
  LAST_STOP: 30,
};

const ARRIVED_M = 300;      // matches check_in_stop's radius
const APPROACH_M = 1200;    // close enough that "you're nearly there" is useful
const CLOSING_WARN_MINS = 45;
const LATE_MINS = 20;

function minsUntilClock(hhmm, now) {
  if (!hhmm) return null;
  const m = String(hhmm).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const target = new Date(now);
  target.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return Math.round((target - now) / 60000);
}

// Returns { key, tone, text, action } | null.
//   key    — stable, so the UI can remember a dismissal
//   tone   — 'urgent' | 'info' | 'good'
//   action — 'check_in' | 'navigate' | null
export function companionMessage({ stop, coords, distanceM, now = new Date() } = {}) {
  if (!stop) return null;

  const candidates = [];
  const name = stop.title ?? 'this stop';

  // --- proximity -----------------------------------------------------------
  if (distanceM != null) {
    if (distanceM <= ARRIVED_M && !stop.arrivedAt) {
      candidates.push({
        p: P.ARRIVED, key: `arrived-${stop.id}`, tone: 'good',
        text: `You're at ${name}.`, k: 'arrived', v: {}, action: 'check_in',
      });
    } else if (distanceM > ARRIVED_M && distanceM <= APPROACH_M && !stop.arrivedAt) {
      const walk = walkMinutes(distanceM);
      candidates.push({
        p: P.APPROACHING, key: `near-${stop.id}`, tone: 'info',
        text: walk ? `${formatDistance(distanceM)} to ${name} — about ${walk} min on foot.`
                   : `${formatDistance(distanceM)} to ${name}.`,
        k: walk ? 'nearWalk' : 'near', v: { d: formatDistance(distanceM), n: walk },
        action: 'navigate',
      });
    }
  }

  // --- the venue's own hours ----------------------------------------------
  const hs = hoursStatus(stop.hours, now);
  if (hs) {
    if (hs.open && hs.closesInMins != null && hs.closesInMins <= CLOSING_WARN_MINS) {
      candidates.push({
        p: P.CLOSING_SOON, key: `closing-${stop.id}`, tone: 'urgent',
        text: `${name} closes in ${hs.closesInMins} minutes.`, k: 'closing', v: { n: hs.closesInMins }, action: null,
      });
    }
    if (!hs.open && !stop.arrivedAt) {
      candidates.push({
        p: P.CLOSED_NOW, key: `closed-${stop.id}`, tone: 'urgent',
        text: hs.opensInMins != null
          ? `${name} isn't open yet — ${hs.opensInMins} minutes to go.`
          : `${name} is closed right now.`,
        k: hs.opensInMins != null ? 'notYet' : 'closed', v: { n: hs.opensInMins },
        action: null,
      });
    }
  }

  // --- the schedule you set yourself --------------------------------------
  const due = minsUntilClock(stop.startTime, now);
  if (due != null && !stop.arrivedAt) {
    if (due <= -LATE_MINS) {
      candidates.push({
        p: P.RUNNING_LATE, key: `late-${stop.id}`, tone: 'urgent',
        text: `You're ${Math.abs(due)} minutes past your ${stop.startTime} slot at ${name}.`,
        k: 'late', v: { n: Math.abs(due), time: stop.startTime },
        action: null,
      });
    } else if (due >= 45) {
      candidates.push({
        p: P.AHEAD, key: `ahead-${stop.id}`, tone: 'good',
        text: `You're ahead of schedule — ${name} isn't until ${stop.startTime}.`,
        k: 'ahead', v: { time: stop.startTime },
        action: null,
      });
    }
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => b.p - a.p);
  const { p, ...msg } = candidates[0];
  return msg;
}

// One closing line for the summary, chosen from what actually happened. No superlatives
// we cannot support — it never says "one of your best" because we have no way to know.
export function outingSummaryLine({ done = 0, skipped = 0, elapsedMins = null } = {}) {
  if (done === 0) return 'Outing closed.';
  const hrs = elapsedMins != null ? Math.floor(elapsedMins / 60) : null;
  const stops = `${done} ${done === 1 ? 'stop' : 'stops'}`;
  if (hrs != null && hrs >= 1) return `${stops} over ${hrs} ${hrs === 1 ? 'hour' : 'hours'}.`;
  if (elapsedMins != null) return `${stops} in ${elapsedMins} minutes.`;
  return `${stops} done.`;
}
