"""lib/travel/stations.js from an OpenStreetMap extract: python tools/discovery/scripts/stations.py <overpass.json>
Only stations that take passengers. The map does not mark the metro extensions still being built, so the 19 open
stations are named here (Wikipedia's list; work on the Bab El Oued side still going on in April 2026, the airport
side announced for July 2027). Cable cars and trains are left out: the map itself says some cars are closed."""
import json, math, pathlib, sys
d = json.load(open(sys.argv[1], encoding='utf8'))['elements']
OPEN = {'Place des Martyrs': 'Place des Martyrs', 'Ali Boumendjel': 'Ali Boumendjel', 'Tafourah - Grande Poste': 'Tafourah - Grande Poste', 'Khelifa Boukhalfa': 'Khelifa Boukhalfa', '1er Mai': '1er Mai', 'Aïssat Idir': 'Aïssat Idir', 'Hamma': 'Hamma', "Jardin d'essai": "Jardin d'Essai", 'Les fusillés': 'Les Fusillés', 'Cité Amirouche': 'Cité Amirouche', 'Mer et Soleil': 'Mer et Soleil', 'Haï El Badr': 'Haï El Badr', 'Station des Ateliers': 'Les Ateliers', 'Gué de Constantine': 'Gué de Constantine', 'Ain Naâdja': 'Aïn Naâdja', 'Bachdjarah - Tennis': 'Bachdjarah Tennis', 'Bachdjerrah': 'Bachdjarah', 'El Harrach Gare': 'El Harrach Gare', 'El-Harrach Centre': 'El Harrach Centre'}
AR = {'Station des Ateliers': 'الورشات'}  # the map's Arabic there is a word-for-word machine translation
out = []
far = lambda a, b: math.hypot((a[3] - b[3]) * 111320, (a[4] - b[4]) * 89000)
for e in d:
    t = e['tags']; n = t.get('name:fr') or t.get('name') or ''; k = 'metro' if t.get('station') == 'subway' and n in OPEN else 'tram' if t.get('railway') == 'tram_stop' and 'SETRAM' in t.get('operator', '').upper() else None
    if not k: continue
    c = e.get('center') or e; r = [k, OPEN.get(n, n) if k == 'metro' else n.replace('Kifane', 'Kiffan'), AR.get(n) or t.get('name:ar') or None, round(c['lat'], 5), round(c['lon'], 5)]
    same = next((x for x in out if x[0] == k and far(x, r) < 180), None)  # one per direction in the map
    if same: same[2] = same[2] or r[2]
    else: out.append(r)
out.sort(key=lambda x: (x[0], x[1])); n = sum(x[0] == 'metro' for x in out); assert n == 19, n
p = pathlib.Path(__file__).resolve().parents[3] / 'lib/travel/stations.js'
p.write_text("""// Metro and tram stops in service in Algiers. Data © OpenStreetMap contributors (ODbL), read 29 December 2026.
// Made by tools/discovery/scripts/stations.py, which says what is left out and why. Bus lines are not known.
import { haversineM } from '../geo';

export const STATIONS = [
""" + ''.join(f"  {json.dumps(x, ensure_ascii=False)},\n" for x in out) + """].map(([kind, name, ar, lat, lng]) => ({ kind, name, ar, lat, lng }));

export const STATION_M = 800; // about ten minutes on foot, in a straight line

const kept = new WeakMap(); // a place does not move while it is held
// The nearest stop within walking reach of a place, or null: { kind, name, ar, distM }.
export function nearestStation(v, max = STATION_M) {
  if (v?.latitude == null || v?.longitude == null) return null;
  let best = kept.get(v);
  if (best === undefined) {
    best = null;
    for (const s of STATIONS) { const distM = haversineM({ lat: s.lat, lng: s.lng }, { lat: v.latitude, lng: v.longitude }); if (!best || distM < best.distM) best = { ...s, distM }; }
    kept.set(v, best);
  }
  return best && best.distM <= max ? best : null;
}
export const stationName = (s, language) => (language === 'ar' && s.ar ? s.ar : s.name);
""", encoding='utf8', newline='\n'); print(n, 'metro', len(out) - n, 'tram')
