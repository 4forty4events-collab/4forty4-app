// The position an outing was planned around, kept in memory only (never in the address or
// storage). Lost on a full page reload, which then plans without distances.
let near = null;
export function setOutingNear(p) { near = p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : null; }
export function getOutingNear() { return near; }
