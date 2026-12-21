import { Easing, Platform } from 'react-native';

// Purday motion. One vocabulary for every moving thing; see docs/design-bible.md §7.
//
// Principles:
//   * Motion explains a change: where a thing came from, where it went, that it worked.
//     It never decorates, and it never makes someone wait: every animation can be
//     interrupted, and the action it accompanies has already happened.
//   * Things enter decelerating (fast start, soft landing) and leave accelerating, and
//     leaving is quicker than entering, so the screen clears out of the way.
//   * Only present-tense things loop (live events, an outing that has started), slowly.
//   * Distances are short (8–24 px). Nothing bounces, flashes or spins for effect.
//   * Under Reduce Motion everything is instant and complete: no transforms, no loops.
//
// Durations (ms):
export const dur = {
  press: 90,     // touch feedback in
  release: 160,  // touch feedback out
  fast: 140,     // state flips: a chip selects, a heart fills, a tab underline moves
  enter: 240,    // sheets, panels, list items, screens arriving
  exit: 170,     // the same things leaving
  emphasis: 360, // a confirmed result: a stop joins the route, a decision settles
  stagger: 36,   // between items entering together (capped at STAGGER_MAX items)
  breathe: 1400, // the live pulse, one half-cycle
};
export const STAGGER_MAX = 6;

// Easing curves (cubic-bezier), named for what they're for.
export const ease = {
  standard: Easing.bezier(0.2, 0, 0, 1),    // a thing moving within the screen
  enter: Easing.bezier(0, 0, 0.2, 1),       // arriving: decelerate
  exit: Easing.bezier(0.4, 0, 1, 1),        // leaving: accelerate
  settle: Easing.bezier(0.3, 1.4, 0.5, 1),  // a confirmed result lands with a slight give (≤ 6% overshoot)
  breathe: Easing.inOut(Easing.sin),
};

// Short travel distances.
export const travel = { item: 8, panel: 24, sheet: 48 };

// Web has no native animation driver; asking for it only logs a fallback warning.
export const ND = Platform.OS !== 'web';

// Pure: the delay for the n-th item of a group entering together.
export const staggerDelay = (index) => Math.min(Math.max(0, index), STAGGER_MAX) * dur.stagger;
