// Outing money maths — pure (no React Native), tested in scripts/expenses.test.mjs.
//
// Everything is integer minor units so totals always reconcile exactly. An expense of N
// split among k people gives each floor(N/k); the leftover units (N mod k) go one each to
// the first people in the split, in the order stored — deterministic, so every phone
// shows the same numbers. Nothing here moves money; it only says who owes whom.

export function shares(amountMinor, splitAmong) {
  const ids = [...new Set(splitAmong ?? [])];
  const k = ids.length;
  if (!k || !(amountMinor > 0)) return new Map();
  const base = Math.floor(amountMinor / k);
  let rem = amountMinor - base * k;
  const out = new Map();
  for (const id of ids) {
    out.set(id, base + (rem > 0 ? 1 : 0));
    if (rem > 0) rem--;
  }
  return out;
}

// Net position per person: positive = is owed money, negative = owes money.
// Also returns what each person paid and what their share of everything was.
export function balances(expenses) {
  const paid = new Map();
  const owed = new Map();
  for (const e of expenses ?? []) {
    paid.set(e.paidBy, (paid.get(e.paidBy) ?? 0) + e.amountMinor);
    shares(e.amountMinor, e.splitAmong).forEach((v, id) => owed.set(id, (owed.get(id) ?? 0) + v));
  }
  const ids = new Set([...paid.keys(), ...owed.keys()]);
  const rows = [...ids].map((id) => ({
    userId: id,
    paidMinor: paid.get(id) ?? 0,
    shareMinor: owed.get(id) ?? 0,
    netMinor: (paid.get(id) ?? 0) - (owed.get(id) ?? 0),
  }));
  rows.sort((a, b) => b.netMinor - a.netMinor);
  return rows;
}

// Fewest-transfers settle-up (greedy: largest debtor pays largest creditor). Optimal for
// the group sizes outings have, and always settles everyone exactly.
export function settleUp(balanceRows) {
  const creditors = balanceRows.filter((r) => r.netMinor > 0).map((r) => ({ id: r.userId, v: r.netMinor }));
  const debtors = balanceRows.filter((r) => r.netMinor < 0).map((r) => ({ id: r.userId, v: -r.netMinor }));
  creditors.sort((a, b) => b.v - a.v);
  debtors.sort((a, b) => b.v - a.v);
  const transfers = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].v, creditors[j].v);
    if (amt > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, amountMinor: amt });
    debtors[i].v -= amt;
    creditors[j].v -= amt;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return transfers;
}

export function totalMinor(expenses) {
  return (expenses ?? []).reduce((s, e) => s + (e.amountMinor || 0), 0);
}

export function normalizeExpense(row) {
  if (!row) return null;
  return {
    id: row.id,
    tripId: row.trip_id,
    title: row.title,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    paidBy: row.paid_by,
    splitAmong: row.split_among ?? [],
    tripItemId: row.trip_item_id ?? null,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}
