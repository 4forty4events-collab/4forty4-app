#!/usr/bin/env python3
"""Validate Purday research files. Usage: python3 -I tools/validate.py [repo_root]"""
import json, sys, os, glob
from jsonschema import Draft202012Validator
root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
place_schema = json.load(open(os.path.join(root, "schemas/place.schema.json")))
pv = Draft202012Validator(place_schema)
errors = 0; seen = {}
for f in sorted(glob.glob(os.path.join(root, "places/algeria/*.json"))):
    try:
        doc = json.load(open(f))
    except Exception as e:
        print(f"PARSE ERROR {f}: {e}"); errors += 1; continue
    recs = doc.get("records", [])
    for r in recs:
        for e in pv.iter_errors(r):
            errors += 1
            print(f"{os.path.basename(f)} :: {r.get('id')} :: {'/'.join(map(str,e.path))} :: {e.message[:160]}")
        rid = r.get("id")
        if rid in seen:
            errors += 1; print(f"DUPLICATE id {rid} in {f} and {seen[rid]}")
        seen[rid] = os.path.basename(f)
        srcids = {s["id"] for s in r.get("sources", [])}
        for k, ev in (r.get("evidence") or {}).items():
            for sid in ev.get("source_ids", []):
                if sid not in srcids:
                    errors += 1; print(f"{rid} evidence.{k} cites missing source {sid}")
    print(f"{os.path.basename(f)}: {len(recs)} records")
print(f"TOTAL records {len(seen)}; errors {errors}")
sys.exit(1 if errors else 0)
