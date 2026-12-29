"""What OpenStreetMap knows of the places that lack it: opening hours. Nothing is written to a database.
  python osm-facts.py <overpass.json> <public-data.json> <out>
A match needs the same name (accents, "restaurant" and the like aside) within 100 m, the same kind of
place, and only one candidate. Writes <out>.json, and <out>.sql with <out>.undo.sql for approval."""
import json, math, re, sys, unicodedata
from collections import Counter
els = json.load(open(sys.argv[1], encoding='utf8'))['elements']; V = [v for v in json.load(open(sys.argv[2], encoding='utf8'))['public.venues'] if not v['is_stub'] and v['latitude']]
DROP = set('restaurant resto cafe cafeteria coffee shop hotel le la les el al de du des d l the salon tea the musee museum pharmacie boulangerie patisserie مطعم مقهي فندق متحف'.split())
def words(s):
    s = unicodedata.normalize('NFKD', s.lower()); s = ''.join(c for c in s if not unicodedata.combining(c)); s = re.sub('[أإآ]', 'ا', s).replace('ة', 'ه').replace('ى', 'ي')
    w = re.findall(r'\w+', s); k = [x for x in w if x not in DROP]; return frozenset(k or w)
P = []
for e in els:
    t = e['tags']; c = e.get('center') or e
    P.append((c['lat'], c['lon'], {words(t[k]) for k in ('name', 'name:fr', 'name:en', 'name:ar', 'alt_name') if t.get(k)}, t, f"{e['type']}/{e['id']}"))
# The kind of thing must agree: a post office called after a district is not the district's beach club.
KIND = {'restaurant': {'restaurant', 'fast_food', 'food_court', 'cafe', 'ice_cream'}, 'cafe': {'cafe', 'ice_cream', 'restaurant', 'pastry', 'bakery', 'fast_food', 'confectionery'}, 'nightlife': {'bar', 'pub', 'nightclub', 'cafe', 'restaurant'}, 'hotel': {'hotel', 'hostel', 'guest_house', 'motel', 'apartment'}, 'travel': {'travel_agency', 'travel_agent'},
        'culture': {'museum', 'gallery', 'theatre', 'arts_centre', 'library', 'cinema', 'attraction', 'monument', 'memorial', 'castle', 'palace', 'building', 'books'}, 'tourism': {'attraction', 'monument', 'memorial', 'castle', 'museum', 'viewpoint'}, 'outdoor': {'park', 'garden', 'zoo', 'nature_reserve', 'beach_resort'}, 'entertainment': {'cinema', 'theatre', 'amusement_arcade', 'theme_park', 'bowling_alley', 'water_park', 'arts_centre'},
        'shopping': {'mall', 'supermarket', 'department_store', 'marketplace', 'books', 'clothes', 'gift'}, 'sports': {'sports_centre', 'stadium', 'fitness_centre', 'swimming_pool', 'pitch'}, 'wellness': {'spa', 'beauty', 'massage', 'public_bath', 'hairdresser', 'fitness_centre', 'sauna'}}
DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; SH = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
def clock(x):
    h, m = map(int, x.split(':')); h %= 24; return f"{(h % 12) or 12}{'' if not m else ':%02d' % m}\u202f{'AM' if h < 12 else 'PM'}"
def hours(o):
    """The plain forms only ("Mo-Sa 09:00-18:00; Fr off"); anything else is left for a person."""
    if o.strip() == '24/7': return {d: 'Open 24 hours' for d in DAYS}
    wk = {d: 'Closed' for d in DAYS}
    for part in [x.strip() for x in o.split(';') if x.strip()]:
        m = re.fullmatch(r'((?:(?:PH|Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:, ?)?)+ )?(off|closed|(?:\d\d:\d\d-\d\d:\d\d(?:, ?)?)+)', part)
        if not m: return None
        idx = set()
        for r in re.split(', ?', (m[1] or 'Mo-Su').strip().strip(',')):
            if r == 'PH': continue
            a, _, b = r.partition('-'); a = SH.index(a); b = SH.index(b) if b else a; idx |= {(a + k) % 7 for k in range((b - a) % 7 + 1)}
        spans = [x.split('-') for x in re.split(', ?', m[2])] if m[2] not in ('off', 'closed') else []
        if any(a == b for a, b in spans): return None
        for k in idx: wk[DAYS[k]] = ', '.join(f'{clock(a)}\u2013{clock(b)}' for a, b in spans) or 'Closed'
    return wk
out = []; n = Counter(); q = lambda x: "'" + str(x).replace("'", "''") + "'"
for v in V:
    a = words(v['name'])
    near = [p for p in P if abs(p[0] - v['latitude']) < .0014 and abs(p[1] - v['longitude']) < .0017 and a in p[2] and KIND.get(v['category'], set()) & {p[3].get(k) for k in ('amenity', 'tourism', 'shop', 'leisure', 'historic', 'office', 'building', 'highway')}]
    near = [p for p in near if math.hypot((p[0] - v['latitude']) * 111320, (p[1] - v['longitude']) * 89000) <= 100]
    if len(near) != 1: n['several'] += len(near) > 1; continue
    t = near[0][3]; row = {'id': v['id'], 'name': v['name'], 'osm': near[0][4], 'osm_name': t['name'], 'metres': round(math.hypot((near[0][0] - v['latitude']) * 111320, (near[0][1] - v['longitude']) * 89000))}; n['matched'] += 1
    if t.get('opening_hours') and not v['hours']:
        h = hours(t['opening_hours']); n['hours' if h else 'hours not readable'] += 1
        if h: row.update(opening_hours=t['opening_hours'], hours=h, checked=t.get('check_date:opening_hours') or t.get('check_date'))
    if 'hours' in row: out.append(row)
json.dump(out, open(sys.argv[3] + '.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
do = ['-- NOT APPLIED. Opening hours from OpenStreetMap (ODbL) for places that have none. Only fills empty hours;', "-- every fact is recorded with its source. Undo: the .undo.sql beside it.", 'begin;']; un = ['begin;']
for r in out:
    i = q(r['id']); say = lambda f: f"insert into venue_attributions (venue_id, field, source, source_ref, licence, credit, retrieved_at) select id, '{f}', 'osm', {q(r['osm'])}, 'ODbL-1.0', '© OpenStreetMap contributors', now() from venues where id = {i} on conflict do nothing;"
    if 'hours' in r: do += [say('hours').replace(f'where id = {i}', f'where id = {i} and hours is null'), f"update venues set hours = {q(json.dumps(r['hours'], ensure_ascii=False))}::jsonb where id = {i} and hours is null;"]; un += [f"update venues set hours = null where id = {i} and hours = {q(json.dumps(r['hours'], ensure_ascii=False))}::jsonb;", f"delete from venue_attributions where venue_id = {i} and field = 'hours' and source = 'osm' and source_ref = {q(r['osm'])};"]
open(sys.argv[3] + '.sql', 'w', encoding='utf8', newline='\n').write('\n'.join(do + ['commit;', ''])); open(sys.argv[3] + '.undo.sql', 'w', encoding='utf8', newline='\n').write('\n'.join(un + ['commit;', '']))
print(len(els), 'in OpenStreetMap;', dict(n), len(out), 'places')
