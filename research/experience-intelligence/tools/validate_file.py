#!/usr/bin/env python3
"""Validate one incoming places file against the place schema, check for internal duplicates and cited sources.
Usage: python3 -I tools/validate_file.py places/algeria/_incoming/oran-wave2.json"""
import json, sys, os
from jsonschema import Draft202012Validator
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v = Draft202012Validator(json.load(open(os.path.join(root, "schemas/place.schema.json"))))
doc = json.load(open(sys.argv[1])); err = 0; seen = set()
for r in doc["records"]:
    for e in v.iter_errors(r):
        err += 1; print(r.get("id"), "/".join(map(str, e.path)), e.message[:150])
    if r.get("id") in seen: err += 1; print("DUP", r.get("id"))
    seen.add(r.get("id"))
    sids = {s["id"] for s in r.get("sources", [])}
    for k, ev in (r.get("evidence") or {}).items():
        for s in ev.get("source_ids", []):
            if s not in sids: err += 1; print(r["id"], "evidence", k, "cites missing", s)
print(f"{len(doc['records'])} records, {err} errors"); sys.exit(1 if err else 0)
