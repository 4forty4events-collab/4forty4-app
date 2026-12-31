#!/usr/bin/env python3
"""Regenerate research-progress.md from the data itself (no hand-typed counts).
Usage: python3 -I tools/progress_report.py [repo_root]"""
import json, glob, os, sys, collections, datetime
root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(root, *a)
TARGET = ["algiers","oran","constantine","annaba","bejaia","tizi-ouzou","tipaza","boumerdes","setif","tlemcen","ghardaia"]
GROUP = {"nightlife":{"nightclub","bar","lounge","cabaret","beach_club","live_music","rooftop"},"dining":{"restaurant","fine_dining"},"cafes":{"cafe","tea_room","patisserie"},
 "stays":{"hotel","spa"},"culture":{"museum","gallery","heritage","religious_site","theatre","cinema","market","souk","district","workshop","festival"},
 "outdoors":{"garden","viewpoint","waterfront","beach","nature_park","hiking","adventure"},"activities":{"theme_park","gaming","bowling","karting","escape_room","shopping_mall","other"}}
def grp(r):
    for g, s in GROUP.items():
        if r["primary_category"] in s: return g
    return "other"
places = {}; names = {}
for f in sorted(glob.glob(P("places/algeria/*.json"))):
    d = json.load(open(f)); names[d["city"]] = d.get("city_name", d["city"]); places[d["city"]] = d["records"]
combos = {os.path.basename(f)[:-5]: json.load(open(f))["records"] for f in glob.glob(P("combinations/cities/*.json"))}
desc = {r["place_id"] for f in glob.glob(P("content/place-descriptions/*.json")) for r in json.load(open(f))["records"]}
logs = collections.defaultdict(list)
for f in glob.glob(P("research-log/*.jsonl")):
    for line in open(f):
        try: e = json.loads(line); key = e.get("city") if os.path.basename(f).startswith("wave") and e.get("city") else os.path.basename(f)[:-6]; logs[key].append(e)
        except Exception: pass
summ = json.load(open(P("engineering/ingest/summary.json")))["outputs"] if os.path.exists(P("engineering/ingest/summary.json")) else {}
L = ["# Research progress", "", f"Regenerated from the data by `tools/progress_report.py` on {datetime.date.today().isoformat()}. Every number below is counted from the files, not estimated.", "",
     "## Totals", ""]
allr = [r for v in places.values() for r in v]
conf = collections.Counter(r["verification"]["confidence"] for r in allr)
L += [f"- Place records: **{len(allr)}** in {len(places)} cities ({conf['high']} high, {conf['medium']} medium, {conf['low']} low confidence).",
      f"- Linked to an existing Purday venue (enrichment, not duplicates): {sum(1 for r in allr if r.get('existing_venue_id'))}.",
      f"- With coordinates: {sum(1 for r in allr if r['location'].get('lat') is not None)}; with published hours: {sum(1 for r in allr if (r.get('hours') or {}).get('text'))}; with a sourced DZD price: {sum(1 for r in allr if (r.get('price') or {}).get('min_dzd'))}.",
      f"- Records with EN/FR/AR descriptions: {len(desc & {r['id'] for r in allr})}.",
      f"- Curated combinations: {sum(len(v) for v in combos.values())}.",
      f"- Searches logged: {sum(1 for v in logs.values() for e in v if ('query' in e or 'query_or_url' in e))}; district × category cells marked done: {sum(1 for v in logs.values() for e in v if e.get('status')=='done')}, marked thin after retries: {sum(1 for v in logs.values() for e in v if e.get('status')=='thin')}.",
      f"- Ingest dry-run: {summ.get('venues_inserts','?')} new rows, {summ.get('venues_updates','?')} enrichments of existing rows, {summ.get('venues_review_queue','?')} held for review (low confidence, suspected duplicates of existing rows, possibly closed).", "",
      "## By city (the 11 target cities first)", "",
      "| City | Records | High/Med/Low | Nightlife | Dining | Cafés | Outdoors | Culture | Activities | Stays | Linked to DB | Districts searched | Searches | Combos |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
for c in TARGET + sorted(set(places) - set(TARGET)):
    rs = places.get(c, []); g = collections.Counter(grp(r) for r in rs); cf = collections.Counter(r["verification"]["confidence"] for r in rs)
    lg = logs.get(c, []); dists = {e["district"] for e in lg if e.get("district")}
    L.append(f"| {names.get(c,c)} | {len(rs)} | {cf['high']}/{cf['medium']}/{cf['low']} | {g['nightlife']} | {g['dining']} | {g['cafes']} | {g['outdoors']} | {g['culture']} | {g['activities']} | {g['stays']} | {sum(1 for r in rs if r.get('existing_venue_id'))} | {len(dists) or '—'} | {sum(1 for e in lg if ('query' in e or 'query_or_url' in e)) or '—'} | {len(combos.get(c, []))} |")
L += ["", "## Category cells still thin after retries (district × category group, from the research logs)", ""]
for c in TARGET:
    th = collections.Counter(e.get("category_group", "?") for e in logs.get(c, []) if e.get("status") == "thin")
    if th: L.append(f"- **{names.get(c,c)}:** " + ", ".join(f"{k} ({v})" for k, v in th.most_common()))
L += ["", "## Waves", ""]
for f in sorted(glob.glob(P("research-log/merge-wave*.json"))):
    m = json.load(open(f)); L.append(f"- Wave {m['wave']}: {sum(m['added_by_city'].values())} records added, {m['duplicates_folded']} duplicates folded into existing records.")
L += ["", "## Sources by type", ""]
st = collections.Counter(s["type"] for r in allr for s in r["sources"])
L += [f"- {k}: {v}" for k, v in st.most_common()]
L += ["", "## Known limits of this environment", "",
      "- OpenStreetMap (Overpass) and Wikimedia Commons are blocked by this session's network settings; Overture was not reached. No map-data records yet.",
      "- Google Maps is not scraped directly (Google's terms). Purday's own Bright Data/Apify harvester is the route; grids and keywords for 10 cities are in `engineering/harvest/` and have not been run.",
      "- Web page fetches are capped at about 400 per hour across all workers, so most low-confidence records rest on one directory listing.",
      "- No licensed images collected."]
open(P("research-progress.md"), "w").write("\n".join(L) + "\n")
print("\n".join(L[:14]))
