// The database returns at most 1,000 rows to one request, whatever limit is asked for. This
// reads them all: `make()` builds the query afresh for each page (ordered by id, so pages
// neither overlap nor leave gaps).
const PAGE = 1000;
export async function fetchAll(make, { pages = 5 } = {}) {
  const first = await make().order('id').range(0, PAGE - 1); if (first.error) throw first.error;
  if ((first.data ?? []).length < PAGE) return first.data ?? [];
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => make().order('id').range((i + 1) * PAGE, (i + 2) * PAGE - 1)));
  for (const r of rest) if (r.error) throw r.error;
  return [first, ...rest].flatMap((r) => r.data ?? []);
}
