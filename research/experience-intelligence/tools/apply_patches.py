#!/usr/bin/env python3
"""Apply enrichment patches (research-log/enrich-wave*/*.jsonl) to place records.
Each patch line: {id, set{...}, add_sources[...], evidence{...}, confidence, operating_status, verdict, note}.
Rules: set only overwrites null/empty fields unless the field is hours/links/location with better precision;
confidence can move up or down as the patch states; duplicates are marked, not deleted; every applied
patch leaves a trace in the record's notes and in research-log/patches-applied.jsonl.
Usage: python3 -I tools/apply_patches.py research-log/enrich-wave4"""
import re, json, glob, os, sys, collections
from jsonschema import Draft202012Validator
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = lambda *a: os.path.join(root, *a)
v = Draft202012Validator(json.load(open(P('schemas/place.schema.json'))))
files = {}; recs = {}
for f in glob.glob(P('places/algeria/*.json')):
    d = json.load(open(f)); files[f] = d
    for r in d['records']: recs[r['id']] = r
PREC = {'unknown': 0, 'city_centre': 1, 'approximate': 2, 'exact': 3}
def empty(x): return x is None or x == '' or x == [] or x == {} or (isinstance(x, dict) and all(empty(y) for y in x.values()))
stats = collections.Counter(); log = []
WAVE = int((re.search(r'wave(\d+)', sys.argv[1]) or [0, 4])[1])
for pf in sorted(glob.glob(os.path.join(sys.argv[1], '*.jsonl'))):
    if pf.endswith('-excluded.jsonl'): continue
    for line in open(pf):
        try: p = json.loads(line)
        except Exception: stats['bad_line'] += 1; continue
        r = recs.get(p.get('id'))
        if not r: stats['unknown_id'] += 1; continue
        before = json.loads(json.dumps(r))
        have = {s['id'] for s in r['sources']}; idmap = {}
        for s in p.get('add_sources', []):
            s = dict(s); sid = s['id']; n = sid; i = 2
            while n in have: n = f"{sid}-{i}"; i += 1
            s['id'] = n; idmap[sid] = n; have.add(n)
            if s['url'] not in {x['url'] for x in r['sources']}: r['sources'].append(s)
            else: idmap[sid] = next(x['id'] for x in r['sources'] if x['url'] == s['url'])
        corr = []
        for k, val in (p.get('set') or {}).items():
            if k == 'location':
                if val and PREC.get(val.get('precision'), 0) > PREC.get((r.get('location') or {}).get('precision'), 0) and val.get('lat') is not None:
                    val = dict(val); val['source_id'] = idmap.get(val.get('source_id'), val.get('source_id')); r['location'] = val
            elif k in ('links', 'hours', 'price', 'moments'):
                cur = r.get(k) or {}
                for kk, vv in (val or {}).items():
                    if not empty(vv) and empty(cur.get(kk)): cur[kk] = vv
                r[k] = cur
            elif k in ('atmosphere', 'suitable_for'):
                r[k] = list(dict.fromkeys((r.get(k) or []) + (val or [])))
            elif k in ('primary_category', 'neighbourhood', 'address') and not empty(val) and val != r.get(k):
                corr.append(f"{k}: {r.get(k)!r} -> {val!r}"); r[k] = val
            elif empty(r.get(k)) and not empty(val):
                r[k] = val
        for k, ev in (p.get('evidence') or {}).items():
            ev = dict(ev); ev['source_ids'] = [idmap.get(s, s) for s in ev.get('source_ids', [])]
            r['evidence'][k] = ev
        verdict = p.get('verdict', '')
        if p.get('confidence') in ('high', 'medium', 'low'):
            if p['confidence'] != r['verification']['confidence']: stats[f"conf_{r['verification']['confidence']}_to_{p['confidence']}"] += 1
            r['verification']['confidence'] = p['confidence']
        if p.get('operating_status'): r['verification']['operating_status'] = p['operating_status']
        if verdict == 'closed':
            r['verification']['operating_status'] = 'possibly_closed'; r['verification']['confidence'] = 'low'
        if verdict == 'rejected':
            r['rejected'] = {'reason': (p.get('note') or 'rejected')[:300], 'wave': WAVE, 'on': '2027-01-01'}
        if verdict.startswith('duplicate_of:'):
            r['verification']['operating_status'] = r['verification'].get('operating_status') or 'unknown'
            r['duplicate_of'] = verdict.split(':', 1)[1]
        r['verification']['last_verified'] = '2027-01-01' if verdict in ('confirmed', 'enriched') else r['verification']['last_verified']
        inv = r.setdefault('investigations', [])
        inv.append({'wave': WAVE, 'verdict': verdict or 'unknown', 'note': ((('corrected ' + '; '.join(corr) + '. ') if corr else '') + (p.get('note') or ''))[:400], 'on': '2027-01-01'})
        if corr: stats['fields_corrected'] += len(corr)
        TYPE_FIX = {'press':'publication','news':'publication','academic':'publication','guide':'publication','booking':'review_platform','official':'official_site'}
        for s_ in r.get('sources', []): s_['type'] = TYPE_FIX.get(s_.get('type'), s_.get('type'))
        errs = list(v.iter_errors(r))
        if errs:
            stats['rejected_invalid'] += 1; r.clear(); r.update(before); continue
        stats[f'verdict_{verdict.split(":")[0] or "none"}'] += 1
        log.append({'id': r['id'], 'patch_file': os.path.basename(pf), 'verdict': verdict})
for f, d in files.items(): json.dump(d, open(f, 'w'), ensure_ascii=False, indent=1)
with open(P('research-log/patches-applied.jsonl'), 'a') as fh:
    for l in log: fh.write(json.dumps(l) + '\n')
print(dict(stats))
