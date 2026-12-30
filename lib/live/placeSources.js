// venue_attributions rows -> what the place page says about its sources. Silent when a source is unknown.
const host = (url) => String(url ?? '').match(/^https?:\/\/(?:www\.)?([^/\s?#]+)/i)?.[1] ?? null;

export function placeSources(rows, hasHours) {
  const h = hasHours ? (rows ?? []).find((r) => r.field === 'hours') : null;
  const site = h && !/^osm/.test(h.source) ? host(h.source_ref) : null;
  return {
    hours: h && /^osm/.test(h.source) ? { kind: 'osm' } : site ? { kind: 'site', host: site, at: h.retrieved_at ?? null } : null,
    osm: (rows ?? []).some((r) => /^osm/.test(r.source)),
  };
}
