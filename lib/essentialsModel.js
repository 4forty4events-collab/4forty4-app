// Pure part of "Around here" (see lib/essentials.js): which map features count as
// essentials, the Overpass query for a box around a place, and grouping by distance.
const R = 700;
function metres(a, b) {
  const toRad = (d) => (d * Math.PI) / 180; const E = 6371000;
  const dLat = toRad(b.lat - a.lat); const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * E * Math.asin(Math.sqrt(s));
}

export const ESSENTIAL_KINDS = ['transit', 'pharmacy', 'cash', 'parking', 'groceries', 'fuel', 'toilets', 'health'];

export function essentialKind(t = {}) {
  if (t.amenity === 'pharmacy' || t.healthcare === 'pharmacy') return 'pharmacy';
  if (t.amenity === 'atm' || t.amenity === 'bank' || t.amenity === 'bureau_de_change') return 'cash';
  if (t.amenity === 'parking' && t.access !== 'private') return 'parking';
  if (t.amenity === 'fuel') return 'fuel';
  if (t.amenity === 'toilets') return 'toilets';
  if (['hospital', 'clinic', 'doctors'].includes(t.amenity)) return 'health';
  if (['supermarket', 'convenience'].includes(t.shop)) return 'groceries';
  if (t.railway === 'station' || t.railway === 'halt' || t.station === 'subway' || t.railway === 'tram_stop'
      || t.amenity === 'bus_station' || t.public_transport === 'station' || t.aerialway === 'station') return 'transit';
  return null;
}

export function essentialsQuery(lat, lng) {
  const dLat = R / 111320; const dLng = R / (111320 * Math.cos((lat * Math.PI) / 180));
  const b = `${lat - dLat},${lng - dLng},${lat + dLat},${lng + dLng}`;
  return `[out:json][timeout:25];(
    nw["amenity"~"^(pharmacy|atm|bank|bureau_de_change|parking|fuel|toilets|hospital|clinic|doctors|bus_station)$"](${b});
    nw["shop"~"^(supermarket|convenience)$"](${b});
    nw["railway"~"^(station|halt|tram_stop)$"](${b});
    nw["station"="subway"](${b}); nw["aerialway"="station"](${b});
  );out center tags 300;`;
}

// Pure: elements -> nearest few per kind, sorted by distance.
export function groupEssentials(elements, lat, lng, perKind = 2) {
  const by = {};
  for (const el of elements ?? []) {
    const t = el.tags ?? {}; const kind = essentialKind(t);
    const la = el.lat ?? el.center?.lat; const ln = el.lon ?? el.center?.lon;
    if (!kind || typeof la !== 'number' || typeof ln !== 'number') continue;
    const m = Math.round(metres({ lat, lng }, { lat: la, lng: ln }));
    if (m > R * 1.2) continue;
    (by[kind] ??= []).push({ id: `${el.type}/${el.id}`, kind, name: t.name ?? t['name:fr'] ?? t['name:ar'] ?? null, brand: t.brand ?? t.operator ?? null, m, lat: la, lng: ln, hours: t.opening_hours ?? null, fee: t.fee ?? null });
  }
  const out = [];
  for (const k of ESSENTIAL_KINDS) {
    const seen = new Set();
    // Nearest first; the same name twice in one kind (a metro and a bus stop called
    // Place des Martyrs) is one row.
    const list = (by[k] ?? []).sort((a, b) => a.m - b.m).filter((x) => {
      const key = (x.name ?? '').trim().toLowerCase();
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    // Unnamed parking/toilets/cash machines are still useful; unnamed shops are not listed.
    const keep = list.filter((x) => x.name || ['parking', 'toilets', 'cash', 'transit'].includes(k)).slice(0, perKind);
    out.push(...keep);
  }
  return out;
}

