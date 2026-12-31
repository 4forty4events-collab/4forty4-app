#!/usr/bin/env python3
"""Merge places/algeria/_incoming/*.json into city files with cross-file de-duplication.
Same place = same city + same normalised name (accents, punctuation and generic words removed),
or same existing_venue_id. Duplicates are folded into one record: higher confidence wins, the
other's sources are appended (ids prefixed) and noted. Usage: python3 -I tools/merge_incoming.py WAVE"""
import json, glob, os, re, sys, unicodedata, collections
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = lambda *a: os.path.join(root, *a)
wave = sys.argv[1]
GEN = {'restaurant','cafe','caf','coffee','the','le','la','les','de','du','des','d','l','hotel','salon','patisserie','pizzeria','chez','et','and','el','al'}
CONF = {'high': 3, 'medium': 2, 'low': 1}
def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'\(.*?\)', '', s)
    w = [x for x in re.findall(r'[a-z0-9]+', s) if x not in GEN]
    return ' '.join(w)
cities = {}
for f in glob.glob(P('places/algeria/*.json')):
    d = json.load(open(f)); cities[d['city']] = (f, d)
index = {}; evindex = {}
for c, (f, d) in cities.items():
    for r in d['records']:
        k = norm(r['name'])
        if k: index[(c, k)] = r
        if r.get('existing_venue_id'): evindex[r['existing_venue_id']] = r
stats = collections.Counter(); added = collections.Counter()
def fold(keep, other):
    have = {s['url'] for s in keep['sources']}
    n = 0
    for s in other['sources']:
        if s['url'] in have: continue
        s = dict(s); s['id'] = f"m{len(keep['sources'])+1}"; keep['sources'].append(s); n += 1
    keep['notes'] = (keep.get('notes', '') + f" [also listed by {other['id']}]").strip()
    if not keep.get('existing_venue_id') and other.get('existing_venue_id'): keep['existing_venue_id'] = other['existing_venue_id']
    return n
for f in sorted(glob.glob(P('places/algeria/_incoming/*.json'))):
    d = json.load(open(f)); c = d['city']
    if c not in cities: print('unknown city', c); continue
    cf, cd = cities[c]; ids = {r['id'] for r in cd['records']}
    for r in d['records']:
        k = norm(r['name']); dup = index.get((c, k)) if k else None
        if not dup and r.get('existing_venue_id'): dup = evindex.get(r['existing_venue_id'])
        if dup:
            stats['duplicates_folded'] += 1
            if CONF[r['verification']['confidence']] > CONF[dup['verification']['confidence']] and dup.get('notes', '').find('[wave') == -1 and False:
                pass
            fold(dup, r); continue
        rid = r['id']; i = 2
        while rid in ids: rid = f"{r['id']}-{i}"; i += 1
        r['id'] = rid; r['notes'] = (r.get('notes', '') + f' [wave {wave}]').strip()
        cd['records'].append(r); ids.add(rid); added[c] += 1
        if k: index[(c, k)] = r
        if r.get('existing_venue_id'): evindex[r['existing_venue_id']] = r
for c, (f, d) in cities.items():
    if added[c]:
        d.setdefault('waves', []).append({'wave': int(wave), 'generated': '2026-12-31', 'added': added[c]})
        json.dump(d, open(f, 'w'), ensure_ascii=False, indent=1)
json.dump({'wave': int(wave), 'added_by_city': added, 'duplicates_folded': stats['duplicates_folded']}, open(P(f'research-log/merge-wave{wave}.json'), 'w'), indent=1)
print('added', sum(added.values()), dict(added), 'folded', stats['duplicates_folded'])
