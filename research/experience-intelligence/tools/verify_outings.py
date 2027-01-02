#!/usr/bin/env python3
"""Check every combination against its stops' records and write an operational status into it.
verified            every stop exists, is medium/high confidence, operating, located; every paid stop has published
                    hours that cover its slot; legs are plausible for the stated mode; season fits.
partially_verified  every stop exists and is medium/high and operating, but some hours or positions are unknown.
unverified          a stop is low confidence, possibly closed, a duplicate, missing, or a check failed.
Usage: python3 -I tools/verify_outings.py"""
import json, glob, os, re, math, collections
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = lambda *a: os.path.join(root, *a)
pl = {r['id']: r for f in glob.glob(P('places/algeria/*.json')) for r in json.load(open(f))['records']}
FREE = {'viewpoint', 'waterfront', 'beach', 'district', 'garden', 'nature_park', 'hiking', 'heritage', 'religious_site'}
SPEED = {'walk': 4.5, 'taxi': 25, 'car': 35, 'tram': 18, 'metro': 25, 'cable_car': 10, 'ferry': 20, 'train': 50}
def hav(a, b):
    R = 6371; p1, p2 = math.radians(a['lat']), math.radians(b['lat']); dl = math.radians(b['lng'] - a['lng']); dp = p2 - p1
    return 2 * R * math.asin(math.sqrt(math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2))
def tmin(s):
    m = re.match(r'^(\d{1,2})[:h](\d{2})?$', s.strip())
    return int(m.group(1)) * 60 + int(m.group(2) or 0) if m else None
def window(text):
    if not text: return None
    t = text.lower().replace('–', '-').replace('—', '-')
    if '24h' in t or '24/7' in t or 'open 24' in t: return (0, 1440)
    m = re.search(r'(\d{1,2}[:h]\d{2}|\d{1,2}h)\s*-\s*(\d{1,2}[:h]\d{2}|\d{1,2}h)', t)
    if not m: return None
    a, b = tmin(m.group(1).replace('h', ':00') if m.group(1).endswith('h') else m.group(1)), tmin(m.group(2).replace('h', ':00') if m.group(2).endswith('h') else m.group(2))
    if a is None or b is None: return None
    if b <= a: b += 1440
    return (a, b)
totals = collections.Counter()
for f in sorted(glob.glob(P('combinations/cities/*.json'))):
    d = json.load(open(f))
    for c in d['records']:
        issues, unknown = [], []
        st = tmin(c['start_time']) if re.match(r'^\d{1,2}:\d{2}$', c['start_time']) else None
        if st is None: unknown.append('start time is a rule (e.g. sunset), not a clock time')
        clock = st; stops = sorted(c['stops'], key=lambda s: s['order']); bad = False
        for i, s in enumerate(stops):
            r = pl.get(s['place_id'])
            if not r: issues.append(f"stop {s['order']}: record missing"); bad = True; continue
            v = r['verification']
            if r.get('rejected'): issues.append(f"stop {s['order']} {r['name']}: rejected ({r['rejected']['reason'][:60]})"); bad = True
            if r.get('duplicate_of'): issues.append(f"stop {s['order']} {r['name']}: duplicate of {r['duplicate_of']}"); bad = True
            if v.get('operating_status') == 'possibly_closed': issues.append(f"stop {s['order']} {r['name']}: possibly closed"); bad = True
            if v['confidence'] == 'low': issues.append(f"stop {s['order']} {r['name']}: low confidence"); bad = True
            if r['location'].get('lat') is None: unknown.append(f"stop {s['order']} {r['name']}: no position")
            paid = r['primary_category'] not in FREE
            w = window((r.get('hours') or {}).get('text'))
            if clock is not None and paid:
                if w is None: unknown.append(f"stop {s['order']} {r['name']}: hours not published")
                else:
                    a, b = clock, clock + s['dwell_minutes']
                    if a < w[0] and a + 1440 > w[1]: issues.append(f"stop {s['order']} {r['name']}: arrives {a//60:02d}:{a%60:02d} before opening")
                    elif b > w[1] and not (a + 1440 <= w[1]): issues.append(f"stop {s['order']} {r['name']}: slot runs past closing")
            if 'summer' in (r.get('season') or []) and 'all_year' not in (r.get('season') or []) and not set(c.get('season') or []) <= {'summer'}:
                issues.append(f"stop {s['order']} {r['name']}: summer-only place in an outing not limited to summer")
            t = s.get('travel_to_next')
            if clock is not None: clock += s['dwell_minutes'] + ((t or {}).get('minutes') or 0)
            if t and i + 1 < len(stops):
                nx = pl.get(stops[i + 1]['place_id'])
                if nx and r['location'].get('lat') is not None and nx['location'].get('lat') is not None:
                    km = hav(r['location'], nx['location']) * 1.35
                    if t.get('mode') == 'walk' and km > 3: issues.append(f"leg {s['order']}: {km:.1f} km on foot")
                    if t.get('minutes') and t.get('mode') in SPEED and km / SPEED[t['mode']] * 60 > t['minutes'] * 2.5 + 10: issues.append(f"leg {s['order']}: {t['minutes']} min looks short for {km:.1f} km by {t['mode']}")
        status = 'unverified' if (bad or issues) else ('partially_verified' if unknown else 'verified')
        c['operational_status'] = status
        c['verification_checks'] = {'checked_on': '2027-01-01', 'issues': issues, 'unknown': unknown}
        totals[status] += 1
    json.dump(d, open(f, 'w'), ensure_ascii=False, indent=1)
print(dict(totals))
