#!/usr/bin/env python3
"""Full validation of the Purday experience-intelligence package.
Usage: python3 -I tools/validate_all.py [repo_root]"""
import json, sys, os, glob, subprocess
from jsonschema import Draft202012Validator
root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(root, *a)
err = []
def load(p):
    try: return json.load(open(p))
    except Exception as e: err.append(f"PARSE {p}: {e}"); return None
r = subprocess.run([sys.executable, "-I", P("tools/validate.py"), root], capture_output=True, text=True)
if r.returncode: err.append("places: " + r.stdout.strip().splitlines()[-1])
places = {}
for f in glob.glob(P("places/algeria/*.json")):
    for rec in load(f)["records"]: places[rec["id"]] = rec
tmpl = {t["id"] for t in load(P("templates/occasions.json"))["templates"]}
cv = Draft202012Validator(load(P("schemas/combination.schema.json")))
ev = Draft202012Validator(load(P("schemas/event.schema.json")))
combo_ids = set(); ncombo = 0
for f in sorted(glob.glob(P("combinations/cities/*.json"))):
    for c in load(f)["records"]:
        ncombo += 1
        for e in cv.iter_errors(c): err.append(f"combo {c.get('id')}: {'/'.join(map(str,e.path))} {e.message[:120]}")
        if c["id"] in combo_ids: err.append(f"dup combo {c['id']}")
        combo_ids.add(c["id"])
        for t in c["template_ids"]:
            if t not in tmpl: err.append(f"combo {c['id']} unknown template {t}")
        for s in c["stops"]:
            if s["place_id"] not in places: err.append(f"combo {c['id']} missing place {s['place_id']}")
            for a in s.get("alternatives", []):
                if a not in places: err.append(f"combo {c['id']} missing alt {a}")
nev = 0; evids = set()
for f in [P("events/festivals.json"), P("nightlife/recurring-events.json")]:
    for e in load(f)["records"]:
        nev += 1
        for x in ev.iter_errors(e): err.append(f"event {e.get('id')}: {x.message[:120]}")
        if e["id"] in evids: err.append(f"dup event {e['id']}")
        evids.add(e["id"])
        vp = e.get("venue_place_id")
        if vp and vp not in places: err.append(f"event {e['id']} venue_place_id {vp} not found")
ndesc = 0
for f in glob.glob(P("content/place-descriptions/*.json")):
    for d in load(f)["records"]:
        ndesc += 1
        if d["place_id"] not in places: err.append(f"desc for missing place {d['place_id']}")
        for lang in ("en", "fr", "ar"):
            if not d.get(lang, {}).get("description"): err.append(f"desc {d['place_id']} missing {lang}")
for f in glob.glob(P("rankings/*.json")) + glob.glob(P("nightlife/*.json")) + glob.glob(P("content/*.json")) + glob.glob(P("combinations/*.json")) + glob.glob(P("templates/*.json")):
    doc = load(f)
    if doc is None: continue
    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ("place_id",) and isinstance(v, str) and v not in places: err.append(f"{os.path.basename(f)} unknown place_id {v}")
                if k == "place_ids" and isinstance(v, list):
                    for x in v:
                        if x not in places: err.append(f"{os.path.basename(f)} unknown place_id {x}")
                walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(doc)
print(f"places {len(places)} | combinations {ncombo} | events {nev} | descriptions {ndesc} | templates {len(tmpl)}")
for e in err[:200]: print("ERROR", e)
print(f"errors {len(err)}")
sys.exit(1 if err else 0)
