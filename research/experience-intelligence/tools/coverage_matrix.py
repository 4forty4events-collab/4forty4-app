#!/usr/bin/env python3
"""Algiers commune x category coverage matrix and nationwide quality metrics, counted from the files.
Usage: python3 -I tools/coverage_matrix.py"""
import json, glob, os, re, unicodedata, collections
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = lambda *a: os.path.join(root, *a)
def fold(s): return re.sub(r'[^a-z ]', ' ', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()).strip()
COMMUNES = ["Alger Centre","Sidi M'Hamed","El Madania","Belouizdad","Bab El Oued","Bologhine","Casbah","Oued Koriche","Bir Mourad Rais","El Biar","Bouzareah","Birkhadem","El Harrach","Baraki","Oued Smar","Bourouba","Hussein Dey","Kouba","Bachdjerrah","Dar El Beida","Bab Ezzouar","Ben Aknoun","Dely Ibrahim","El Hammamet","Rais Hamidou","Djasr Kasentina","El Mouradia","Hydra","Mohammadia","Bordj El Kiffan","El Magharia","Beni Messous","Les Eucalyptus","Birtouta","Tessala El Merdja","Ouled Chebel","Sidi Moussa","Ain Taya","Bordj El Bahri","El Marsa","Haraoua","Rouiba","Reghaia","Ain Benian","Staoueli","Zeralda","Mahelma","Rahmania","Souidania","Cheraga","Ouled Fayet","El Achour","Draria","Douera","Baba Hassen","Khraicia","Saoula"]
ALIAS = {"sidi fredj": "Staoueli", "sidi ferruch": "Staoueli", "club des pins": "Staoueli", "moretti": "Staoueli", "palm beach": "Staoueli", "sablettes": "Mohammadia", "pins maritimes": "Mohammadia", "bananiers": "Mohammadia", "val d hydra": "Hydra", "paradou": "Hydra", "telemly": "Alger Centre", "didouche": "Alger Centre", "grande poste": "Alger Centre", "audin": "Alger Centre", "hamma": "Belouizdad", "ruisseau": "Belouizdad", "jardin d essai": "Belouizdad", "riadh el feth": "El Madania", "maqam": "El Madania", "kettani": "Bab El Oued", "madrague": "Ain Benian", "cap caxine": "Ain Benian", "garidi": "Kouba", "vieux kouba": "Kouba", "golf": "El Mouradia", "said hamdine": "Bir Mourad Rais", "tamaris": "Mohammadia", "ardis": "Mohammadia", "cite 5 juillet": "Bab Ezzouar", "lido": "Bordj El Kiffan", "fort de l eau": "Bordj El Kiffan", "tamentfoust": "El Marsa", "la perouse": "El Marsa", "bainem": "Ain Benian", "triolet": "Bab El Oued", "notre dame": "Bologhine", "saint eugene": "Bologhine", "pointe pescade": "Rais Hamidou", "frais vallon": "Bab El Oued", "hydra": "Hydra", "ain naadja": "Gue de Constantine", "gue de constantine": "Djasr Kasentina", "bir mourad": "Bir Mourad Rais", "ben aknoun": "Ben Aknoun", "bouzareah": "Bouzareah", "dely": "Dely Ibrahim", "ouled fayet": "Ouled Fayet", "cheraga": "Cheraga", "zeralda": "Zeralda", "draria": "Draria"}
KEYS = [(fold(c), c) for c in COMMUNES] + [(k, v if v in COMMUNES else "Djasr Kasentina") for k, v in ALIAS.items()]
KEYS.sort(key=lambda x: -len(x[0]))
def commune(r):
    t = fold(' '.join(filter(None, [r.get('neighbourhood'), r.get('address'), r['name']])))
    for k, c in KEYS:
        if k and re.search(r'\b' + re.escape(k) + r'\b', t): return c
    return None
GROUP = {"nightlife": {"nightclub","bar","lounge","cabaret","beach_club","live_music","rooftop"}, "dining": {"restaurant","fine_dining"}, "cafes": {"cafe","tea_room","patisserie"}, "stays": {"hotel","spa"}, "culture": {"museum","gallery","heritage","religious_site","theatre","cinema","market","souk","district","workshop","festival"}, "outdoors": {"garden","viewpoint","waterfront","beach","nature_park","hiking"}, "activities": {"adventure","theme_park","gaming","bowling","karting","escape_room","shopping_mall","other"}}
def grp(r): return next((g for g, s in GROUP.items() if r['primary_category'] in s), 'other')
places = {}
for f in glob.glob(P('places/algeria/*.json')): places[json.load(open(f))['city']] = json.load(open(f))['records']
alg = places['algiers']
logs = [json.loads(l) for f in glob.glob(P('research-log/*.jsonl')) for l in open(f) if l.strip().startswith('{')]
alog = [e for e in logs if (e.get('city') in (None, 'algiers'))]
searched = collections.defaultdict(lambda: collections.Counter())
for e in alog:
    d = e.get('district') or e.get('commune') or ''
    c = commune({'name': d}) if d else None
    if c and (e.get('query') or e.get('query_or_url')): searched[c][e.get('lang', '?')] += 1
M = {c: {"records": 0, "verified": 0, "by_group": collections.Counter(), "verified_by_group": collections.Counter()} for c in COMMUNES}
unplaced = 0
for r in alg:
    if r.get('duplicate_of') or r.get('rejected'): continue
    c = commune(r)
    if c not in M: unplaced += 1; continue
    g = grp(r); ver = r['verification']['confidence'] in ('high', 'medium') and r['verification'].get('operating_status') != 'possibly_closed'
    M[c]['records'] += 1; M[c]['by_group'][g] += 1
    if ver: M[c]['verified'] += 1; M[c]['verified_by_group'][g] += 1
rows = []
for c in COMMUNES:
    m = M[c]; s = searched.get(c, {})
    rows.append({"commune": c, "researched_by_name": bool(s), "searches_by_language": dict(s), "records": m['records'], "verified_medium_or_high": m['verified'], "by_category_group": dict(m['by_group']), "verified_by_category_group": dict(m['verified_by_group']), "missing_groups": [g for g in GROUP if not m['by_group'].get(g)]})
json.dump({"generated": "2027-01-01", "method": "Commune from the record's neighbourhood, address or name (names and known neighbourhood aliases); searches from research logs whose district names a commune.", "records_without_commune": unplaced, "communes": rows}, open(P('engineering/coverage/algiers-commune-matrix.json'), 'w'), ensure_ascii=False, indent=1)
L = ["# Algiers coverage matrix", "", f"Generated 2027-01-01 by `tools/coverage_matrix.py` from the research files. {len(alg)} Algiers records; {unplaced} could not be placed in a commune from their text (no neighbourhood or address).", "", "Verified = medium or high confidence and not flagged closed. Groups: N nightlife, D dining, C cafés, S stays, Cu culture, O outdoors, A activities.", "",
     "| Commune | Searched by name (FR/EN/AR) | Records | Verified | N | D | C | S | Cu | O | A | Missing groups |", "|---|---|---|---|---|---|---|---|---|---|---|---|"]
for r in sorted(rows, key=lambda x: -x['records']):
    s = r['searches_by_language']; g = r['by_category_group']
    L.append(f"| {r['commune']} | {'yes ' + str(s.get('fr',0)) + '/' + str(s.get('en',0)) + '/' + str(s.get('ar',0)) if r['researched_by_name'] else 'no'} | {r['records']} | {r['verified_medium_or_high']} | {g.get('nightlife',0)} | {g.get('dining',0)} | {g.get('cafes',0)} | {g.get('stays',0)} | {g.get('culture',0)} | {g.get('outdoors',0)} | {g.get('activities',0)} | {', '.join(r['missing_groups'])} |")
zero = [r['commune'] for r in rows if r['records'] == 0]
L += ["", f"Communes with no record at all ({len(zero)}): " + (", ".join(zero) or "none"), f"Communes never searched by name: {sum(1 for r in rows if not r['researched_by_name'])} of {len(rows)}."]
open(P('engineering/coverage/algiers-commune-matrix.md'), 'w').write("\n".join(L) + "\n")
# nationwide quality metrics
allr = [r for v in places.values() for r in v]
uniq = [r for r in allr if not r.get('duplicate_of') and not r.get('rejected')]
def has(r, k): return bool((r.get(k) or {}) if not isinstance(r.get(k), str) else r.get(k))
Q = {"generated": "2027-01-01",
     "unique_places": len(uniq), "duplicates_marked": len(allr) - len(uniq),
     "independently_verified": sum(1 for r in uniq if len({s['url'].split('/')[2] if '//' in s['url'] else s['url'] for s in r['sources']}) >= 2 and r['verification']['confidence'] in ('high', 'medium')),
     "by_confidence": dict(collections.Counter(r['verification']['confidence'] for r in uniq)),
     "possibly_closed": sum(1 for r in uniq if r['verification'].get('operating_status') == 'possibly_closed'),
     "with_published_hours": sum(1 for r in uniq if (r.get('hours') or {}).get('text')),
     "with_hours_from_official_source": sum(1 for r in uniq if (r.get('hours') or {}).get('text') and r['evidence'].get('hours', {}).get('status') in ('official', 'verified')),
     "with_coordinates": sum(1 for r in uniq if r['location'].get('lat') is not None),
     "with_exact_coordinates": sum(1 for r in uniq if r['location'].get('precision') == 'exact'),
     "with_sourced_price_dzd": sum(1 for r in uniq if (r.get('price') or {}).get('min_dzd')),
     "with_website": sum(1 for r in uniq if (r.get('links') or {}).get('website')),
     "with_social_link": sum(1 for r in uniq if (r.get('links') or {}).get('instagram') or (r.get('links') or {}).get('facebook')),
     "with_licensed_image": sum(1 for r in uniq if any(i.get('rights') in ('cc0', 'cc-by', 'cc-by-sa', 'public_domain') for i in r.get('images', []))),
     "investigated_by_enrichment": sum(1 for r in uniq if r.get('investigations')),
     "enrichment_verdicts": dict(collections.Counter(i['verdict'] for r in uniq for i in r.get('investigations', []))),
     "by_city_group": {c: dict(collections.Counter(grp(r) for r in v if not r.get('duplicate_of'))) for c, v in places.items()},
     "search_language_share": dict(collections.Counter(e.get('lang') for e in logs if e.get('query') and e.get('lang') in ('fr', 'en', 'ar'))),
     "outings": dict(collections.Counter(c.get('operational_status', 'unchecked') for f in glob.glob(P('combinations/cities/*.json')) for c in json.load(open(f))['records']))}
json.dump(Q, open(P('engineering/coverage/quality-metrics.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps({k: Q[k] for k in Q if k not in ('by_city_group',)}, ensure_ascii=False)[:1500]); print('\n'.join(L[-2:]))
