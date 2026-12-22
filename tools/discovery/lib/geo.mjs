// Geometry for the discovery grid. Coordinates are [lng, lat] inside GeoJSON and
// { lat, lng } everywhere else.
const R_EARTH = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

export function metres(a, b) {
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}

// Offset a point by metres north/east (small distances).
export function offset(p, north, east) {
  return { lat: p.lat + north / 111320, lng: p.lng + east / (111320 * Math.cos(rad(p.lat))) };
}

// GeoJSON Polygon / MultiPolygon -> array of polygons, each an array of rings of [lng, lat].
export function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function inRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > pt.lat) !== (yj > pt.lat) && pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function inGeometry(pt, geometry) {
  for (const poly of polygonsOf(geometry)) {
    if (!inRing(pt, poly[0])) continue;
    if (poly.slice(1).some((hole) => inRing(pt, hole))) continue;
    return true;
  }
  return false;
}

// Distance in metres from a point to the nearest boundary edge (planar approximation,
// fine at city scale).
export function distanceToBoundary(pt, geometry) {
  const kx = 111320 * Math.cos(rad(pt.lat)); const ky = 111320;
  let best = Infinity;
  for (const poly of polygonsOf(geometry)) for (const ring of poly) {
    for (let i = 1; i < ring.length; i++) {
      const ax = (ring[i - 1][0] - pt.lng) * kx; const ay = (ring[i - 1][1] - pt.lat) * ky;
      const bx = (ring[i][0] - pt.lng) * kx; const by = (ring[i][1] - pt.lat) * ky;
      const dx = bx - ax; const dy = by - ay; const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) best = d;
    }
  }
  return best;
}

export function bboxOf(geometry) {
  let minLat = 90, minLng = 180, maxLat = -90, maxLng = -180;
  for (const poly of polygonsOf(geometry)) for (const [lng, lat] of poly[0]) {
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
  }
  return { minLat, minLng, maxLat, maxLng };
}

export function centroidOf(geometry) {
  let sx = 0, sy = 0, n = 0;
  for (const poly of polygonsOf(geometry)) for (const [lng, lat] of poly[0]) { sx += lng; sy += lat; n++; }
  return n ? { lat: sy / n, lng: sx / n } : null;
}

// Hexagonal grid of circles of radius r that covers the geometry with no gaps: centres
// r*sqrt(3) apart in rows 1.5r apart. A circle is kept if its centre is inside the area or
// the area's edge passes within r of it (coastal and border cells).
export function hexCircles(geometry, r) {
  const b = bboxOf(geometry);
  const origin = { lat: b.minLat, lng: b.minLng };
  const dx = r * Math.sqrt(3); const dy = r * 1.5;
  const heightM = metres(origin, { lat: b.maxLat, lng: b.minLng });
  const widthM = metres({ lat: (b.minLat + b.maxLat) / 2, lng: b.minLng }, { lat: (b.minLat + b.maxLat) / 2, lng: b.maxLng });
  const out = [];
  for (let row = 0, y = -r; y <= heightM + r; row++, y += dy) {
    for (let x = (row % 2 ? dx / 2 : 0) - r; x <= widthM + r; x += dx) {
      const c = offset(origin, y, x);
      if (inGeometry(c, geometry) || distanceToBoundary(c, geometry) < r) out.push(c);
    }
  }
  return out;
}

// Four children that together cover the parent disc: centres at (+-r/2, +-r/2), radius
// r/sqrt(2) is the exact cover; 0.75r leaves a margin.
export function splitCircle(c, r) {
  const d = r / 2;
  return [offset(c, d, d), offset(c, d, -d), offset(c, -d, d), offset(c, -d, -d)].map((p) => ({ ...p, r: r * 0.75 }));
}
