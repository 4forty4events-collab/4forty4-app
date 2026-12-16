// PlanIt — the deterministic half of "change your day without starting over".
//
// Everything that decides a number lives here, pure and synchronous, so a What-If preview,
// a Quick Switch impact and the AI's proposals are all measured by the same rules — and
// the model never computes a total (Design Bible §14: the app calculates, the AI explains).
//
// Honesty rules encoded here, not left to the UI:
//   · A cost is one of: 'yours' (you typed it), 'listed' (the venue's published price),
//     'estimated' (a price our pipeline inferred). Unknown is null — never zero — and the
//     totals report how many stops had no price instead of silently under-counting.
//   · Travel is straight-line distance. A walking figure is offered only under 2.5 km and
//     is always labelled an estimate; we have no routing data and do not pretend to.
//   · A finish time exists only if the last stop has both a time and a duration.

import { haversineM, walkMinutes } from '../geo';

export const ROLES = ['primary', 'must_visit', 'flexible', 'optional'];
export const ROLE_LABEL = {
  primary: 'Primary', must_visit: 'Must-visit', flexible: 'Flexible', optional: 'Optional extra',
};
export const ROLE_HINT = {
  primary: 'Part of the plan.',
  must_visit: 'Protected — never dropped or moved without asking you.',
  flexible: 'Fine to change, shorten or swap if the day runs late.',
  optional: 'A nice-to-have. First to go if time runs out.',
};

// "Ask Purday" quick options for one stop. Each text carries exactly one keyword the
// curator routes on (cheaper / indoor / eat; "nearby" matches none and keeps the stop's
// own category) and says "this stop" instead of the name, so a name like "Budget Inn"
// can't change the question. scripts/planit.test.mjs checks them against the curator.
export const ASK_OPTIONS = [
  { id: 'cheaper', label: 'Cheaper', text: 'Find somewhere cheaper for this stop' },
  { id: 'indoor', label: 'Indoor', text: 'Find an indoor option for this stop' },
  { id: 'food', label: 'Food instead', text: 'Find somewhere to eat instead of this stop' },
  { id: 'nearby', label: 'Anything nearby', text: 'Suggest something nearby instead of this stop' },
];

const INACTIVE = new Set(['skipped', 'cancelled']);
export const isActiveStop = (it) => !INACTIVE.has(it?.state);

// ---------------------------------------------------------------- time
export function toMins(hhmm) {
  const m = String(hhmm ?? '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]); const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}
export function fromMins(mins) {
  if (mins == null || !Number.isFinite(mins)) return null;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

// Same ORDER BY as the server RPCs: day, sort_order, created_at.
export function orderPlan(items) {
  return [...(items ?? [])].sort((a, b) => (
    String(a.dayDate ?? '').localeCompare(String(b.dayDate ?? ''))
    || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))
  ));
}

// ---------------------------------------------------------------- cost
// -> { amount, source } | { amount: null, source: null }
export function stopCost(it) {
  if (it?.estCost != null && Number.isFinite(Number(it.estCost))) return { amount: Number(it.estCost), source: 'yours' };
  if (it?.pricePerPerson != null && Number.isFinite(Number(it.pricePerPerson))) {
    return { amount: Number(it.pricePerPerson), source: it.priceEstimated ? 'estimated' : 'listed' };
  }
  return { amount: null, source: null };
}

// ---------------------------------------------------------------- totals
export function planTotals(items, { budget = null } = {}) {
  const ordered = orderPlan(items);
  const active = ordered.filter(isActiveStop);
  let total = 0; let unpriced = 0; let estimatedParts = 0;
  for (const it of active) {
    const c = stopCost(it);
    if (c.amount == null) unpriced += 1;
    else { total += c.amount; if (c.source !== 'listed') estimatedParts += 1; }
  }
  const last = [...active].reverse().find((it) => it.startTime);
  const lastStart = last ? toMins(last.startTime) : null;
  const finish = lastStart != null && last.durationMins ? fromMins(lastStart + last.durationMins) : null;
  const b = budget != null && Number(budget) > 0 ? Number(budget) : null;
  return {
    stops: active.length,
    completed: ordered.filter((it) => it.state === 'completed').length,
    total: Math.round(total),
    unpriced,
    // true when any part of the total is a typed or inferred figure rather than a listed price
    isEstimate: estimatedParts > 0 || unpriced > 0,
    finish,
    budget: b,
    remaining: b != null ? Math.round(b - total) : null,
    overBudget: b != null && total > b,
    mustVisit: active.filter((it) => it.role === 'must_visit').length,
  };
}

// ---------------------------------------------------------------- travel
export function hop(a, b) {
  if (a?.lat == null || b?.lat == null) return null;
  const m = haversineM({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
  if (m == null) return null;
  return { meters: Math.round(m), walkMins: walkMinutes(m) };   // walkMins: estimate or null
}

// ---------------------------------------------------------------- schedule
// Conflicts within each day. A conflict is reported only when we can actually show it:
// both stops timed, and the earlier one has a duration. Travel is added only when a
// walking estimate exists, and the conflict then says so.
export function scheduleConflicts(items) {
  const out = [];
  const byDay = new Map();
  orderPlan(items).filter(isActiveStop).forEach((it) => {
    const k = it.dayDate ?? '';
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(it);
  });
  for (const list of byDay.values()) {
    for (let i = 0; i < list.length - 1; i += 1) {
      const a = list[i]; const b = list[i + 1];
      const aStart = toMins(a.startTime); const bStart = toMins(b.startTime);
      if (aStart == null || bStart == null) continue;
      if (bStart < aStart) {
        out.push({ kind: 'order', itemId: b.id, prevId: a.id, aTitle: a.title ?? null, bTitle: b.title ?? null, text: `${b.title ?? 'A stop'} is scheduled before ${a.title ?? 'the stop above it'}.` });
        continue;
      }
      if (!a.durationMins) continue;
      const h = hop(a, b);
      const travel = h?.walkMins ?? 0;
      const freeAt = aStart + a.durationMins + travel;
      if (freeAt > bStart) {
        out.push({
          kind: 'overlap', itemId: b.id, prevId: a.id, lateBy: freeAt - bStart, travelIncluded: travel > 0, travel, aTitle: a.title ?? null, bTitle: b.title ?? null,
          text: travel > 0
            ? `${a.title ?? 'The previous stop'} plus ~${travel} min walking (estimate) runs ${freeAt - bStart} min into ${b.title ?? 'the next stop'}.`
            : `${a.title ?? 'The previous stop'} runs ${freeAt - bStart} min into ${b.title ?? 'the next stop'}.`,
        });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- scenario ops
// Apply the SAME op vocabulary the server's apply_plan_changes accepts, to an in-memory
// copy. `lookup` resolves an alternative id or an added listing to its display fields.
export function applyOps(items, ops, { lookupAlt = () => null, lookupListing = () => null } = {}) {
  let next = (items ?? []).map((it) => ({ ...it }));
  const errors = [];
  let tmp = 0;
  for (const op of ops ?? []) {
    const idx = op.item ? next.findIndex((it) => it.id === op.item) : -1;
    const it = idx >= 0 ? next[idx] : null;
    if (op.op !== 'add' && !it) { errors.push(`missing stop for ${op.op}`); continue; }
    switch (op.op) {
      case 'set_time': next[idx] = { ...it, startTime: op.time ?? null }; break;
      case 'set_role': next[idx] = { ...it, role: op.role }; break;
      case 'set_duration': next[idx] = { ...it, durationMins: op.mins ?? null }; break;
      case 'set_cost': next[idx] = { ...it, estCost: op.cost ?? null }; break;
      case 'move': next[idx] = { ...it, sortOrder: op.sort, dayDate: op.day !== undefined ? op.day : it.dayDate }; break;
      case 'skip':
        if (it.state === 'completed') { errors.push(`${it.title} is completed`); break; }
        next[idx] = { ...it, state: 'skipped' }; break;
      case 'remove':
        if (it.state === 'completed') { errors.push(`${it.title} is completed`); break; }
        if (it.role === 'must_visit' && !op.confirm_must_visit) { errors.push(`${it.title} is a must-visit`); break; }
        next = next.filter((x) => x.id !== op.item); break;
      case 'switch': {
        if (it.state === 'completed') { errors.push(`${it.title} is completed`); break; }
        const alt = lookupAlt(op.alt);
        if (!alt) { errors.push('backup not found'); break; }
        next[idx] = {
          ...it, kind: alt.kind, targetId: alt.targetId, title: alt.title, coverImageUrl: alt.coverImageUrl,
          pricePerPerson: alt.pricePerPerson, priceEstimated: alt.priceEstimated, estCost: null,
          lat: alt.lat, lng: alt.lng, hours: alt.hours, arrivedAt: null, checkinVerified: false,
          customPlace: alt.customPlace ?? null,
        };
        break;
      }
      case 'add': {
        const l = op.kind === 'custom' && op.place
          ? { title: op.place.name, customPlace: op.place, estCost: op.place.est_cost ?? null }
          : lookupListing(op.kind, op.id);
        if (!l) { errors.push('listing not found'); break; }
        tmp += 1;
        next.push({
          ...l, id: `preview-${tmp}`, kind: op.kind, targetId: op.id, sortOrder: op.sort ?? 0,
          dayDate: op.day ?? null, startTime: op.time ?? null, role: op.role ?? 'primary',
          state: 'upcoming', isPreview: true,
        });
        break;
      }
      default: errors.push(`unknown op ${op.op}`);
    }
  }
  return { items: next, errors };
}

// Compare a scenario with the saved plan. Everything a person needs before committing.
export function comparePlans(before, after, { budget = null } = {}) {
  const a = planTotals(before, { budget });
  const b = planTotals(after, { budget });
  const beforeIds = new Set((before ?? []).filter(isActiveStop).map((x) => x.id));
  const afterIds = new Set((after ?? []).filter(isActiveStop).map((x) => x.id));
  const dropped = (before ?? []).filter((x) => beforeIds.has(x.id) && !afterIds.has(x.id));
  const conflictsBefore = scheduleConflicts(before);
  const conflictsAfter = scheduleConflicts(after);
  const key = (c) => `${c.kind}:${c.prevId}:${c.itemId}`;
  const seen = new Set(conflictsBefore.map(key));
  return {
    before: a,
    after: b,
    costDelta: b.total - a.total,
    stopDelta: b.stops - a.stops,
    finishBefore: a.finish,
    finishAfter: b.finish,
    droppedMustVisit: dropped.filter((x) => x.role === 'must_visit'),
    dropped,
    newConflicts: conflictsAfter.filter((c) => !seen.has(key(c))),
    resolvedConflicts: conflictsBefore.filter((c) => !conflictsAfter.some((d) => key(d) === key(c))),
  };
}

// "What if we start N minutes later?" -> set_time ops for every timed, not-yet-done stop
// from `fromItemId` onward (or the whole day). Completed and current-and-arrived stops are
// left alone: you cannot reschedule something that already happened.
export function shiftOps(items, minutes, { fromItemId = null, dayDate } = {}) {
  const ordered = orderPlan(items).filter(isActiveStop)
    .filter((it) => dayDate === undefined || (it.dayDate ?? null) === dayDate);
  const start = fromItemId ? ordered.findIndex((it) => it.id === fromItemId) : 0;
  if (start < 0) return [];
  return ordered.slice(start)
    .filter((it) => it.startTime && it.state !== 'completed' && !(it.state === 'current' && it.arrivedAt))
    .map((it) => {
      const m = toMins(it.startTime) + minutes;
      return m < 0 || m > 23 * 60 + 59 ? null : { op: 'set_time', item: it.id, time: fromMins(m) };
    })
    .filter(Boolean);
}

// "What if I only spend X?" -> which stops to drop to fit, cheapest-sacrifice first:
// optional, then flexible, then primary — never a must-visit, never a completed stop.
// Returns { ops, fits, total } and says honestly when it cannot get under the cap.
export function budgetCapOps(items, cap) {
  const order = { optional: 0, flexible: 1, primary: 2 };
  const t = planTotals(items);
  let total = t.total;
  const ops = [];
  if (!(cap > 0) || total <= cap) return { ops, fits: total <= cap, total };
  const candidates = orderPlan(items)
    .filter((it) => isActiveStop(it) && it.state !== 'completed' && it.role !== 'must_visit' && !(it.state === 'current' && it.arrivedAt))
    .map((it) => ({ it, cost: stopCost(it).amount }))
    .filter((c) => c.cost != null && c.cost > 0)
    .sort((x, y) => (order[x.it.role] ?? 2) - (order[y.it.role] ?? 2) || y.cost - x.cost);
  for (const c of candidates) {
    if (total <= cap) break;
    ops.push({ op: 'skip', item: c.it.id });
    total -= c.cost;
  }
  return { ops, fits: total <= cap, total: Math.round(total) };
}

// Quick Switch impact: current stop vs a backup, in the context of its neighbours.
export function switchImpact(items, itemId, alt) {
  const ordered = orderPlan(items).filter(isActiveStop);
  const i = ordered.findIndex((x) => x.id === itemId);
  if (i < 0 || !alt) return null;
  const cur = ordered[i];
  const prev = ordered[i - 1] ?? null;
  const next = ordered[i + 1] ?? null;
  const cCur = stopCost(cur); const cAlt = stopCost(alt);
  const costDelta = cCur.amount != null && cAlt.amount != null ? Math.round(cAlt.amount - cCur.amount) : null;
  const legs = (x) => {
    const a = prev ? hop(prev, x) : null; const b = next ? hop(x, next) : null;
    if ((prev && !a) || (next && !b)) return null;
    return (a?.meters ?? 0) + (b?.meters ?? 0);
  };
  const before = legs(cur); const after = legs(alt);
  const travelDeltaM = before != null && after != null && (prev || next) ? after - before : null;
  const travelDeltaWalk = travelDeltaM != null && Math.abs(travelDeltaM) <= 2500 ? Math.round(travelDeltaM / 75) : null;
  return {
    current: { title: cur.title, cost: cCur },
    proposed: { title: alt.title, cost: cAlt },
    costDelta,
    travelDeltaM,
    travelDeltaWalk,              // minutes, straight-line walking estimate, or null
    nextTitle: next?.title ?? null,
    scheduleAffected: !!(travelDeltaWalk && travelDeltaWalk > 5 && next?.startTime),
  };
}

// ---------------------------------------------------------------- badges
// Real state only, at most three, in priority order. Each carries the action it opens.
export function stopBadges(it, { altCount = 0, bookingStatus = null } = {}) {
  const out = [];
  if (it.state === 'completed') out.push({ key: 'completed', label: 'COMPLETED', tone: 'success' });
  else if (it.state === 'current') out.push({ key: 'in_progress', label: 'IN PROGRESS', tone: 'accent' });
  else if (it.state === 'skipped') out.push({ key: 'skipped', label: 'SKIPPED', tone: 'mute' });
  else if (it.state === 'cancelled') out.push({ key: 'cancelled', label: 'CANCELLED', tone: 'mute' });
  if (bookingStatus === 'confirmed') out.push({ key: 'booked', label: 'BOOKED', tone: 'success' });
  if (it.role === 'must_visit') out.push({ key: 'must_visit', label: 'MUST-VISIT', tone: 'accent2', action: 'role' });
  else if (it.role === 'flexible') out.push({ key: 'flexible', label: 'FLEXIBLE', tone: 'mute', action: 'role' });
  else if (it.role === 'optional') out.push({ key: 'optional', label: 'OPTIONAL', tone: 'mute', action: 'role' });
  if (altCount > 0) out.push({ key: 'plan_b', label: `PLAN B · ${altCount}`, n: altCount, tone: 'info', action: 'plan_b' });
  if (it.customPlace) out.push({ key: 'unverified', label: 'ADDED BY YOU', tone: 'mute' });
  return out.slice(0, 3);
}

// ---------------------------------------------------------------- placement
// Ops that insert a new stop right after `afterItemId` (or at the end of its day /
// the plan when null), renumbering that day's stops so the order is unambiguous.
// `add` is the add-op body without sort/day: { kind, id } or { kind: 'custom', place }.
// Applied through apply_plan_changes, so the renumber and the insert land together.
export function placementOps(items, afterItemId, add) {
  const ordered = orderPlan(items);
  const anchor = afterItemId ? ordered.find((it) => it.id === afterItemId) : null;
  const day = anchor ? anchor.dayDate ?? null : (ordered[ordered.length - 1]?.dayDate ?? null);
  const dayList = ordered.filter((it) => (it.dayDate ?? null) === day);
  const insertAt = anchor ? dayList.findIndex((it) => it.id === anchor.id) + 1 : dayList.length;
  const ops = [];
  let sort = 0;
  dayList.forEach((it, i) => {
    if (i === insertAt) sort += 10;              // leave the slot for the new stop
    if ((it.sortOrder ?? 0) !== sort) ops.push({ op: 'move', item: it.id, sort });
    sort += 10;
  });
  ops.push({ op: 'add', ...add, sort: insertAt * 10, day, role: add.role ?? 'primary' });
  return ops;
}

// Render a conflict (from findConflicts) in the current language. The model keeps its
// English `text` for tests and logs; screens call this with the locale's t().
export function conflictText(c, t) {
  if (!c || typeof t !== 'function') return c?.text ?? '';
  if (c.kind === 'order') return t('stop.c_order', { a: c.aTitle ?? t('stop.stopAbove'), b: c.bTitle ?? t('stop.aStop') });
  const args = { a: c.aTitle ?? t('stop.prevStop'), b: c.bTitle ?? t('stop.nextStop'), n: c.lateBy, t: c.travel };
  return c.travelIncluded ? t('stop.c_overlapWalk', args) : t('stop.c_overlap', args);
}
