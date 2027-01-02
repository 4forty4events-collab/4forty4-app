#!/usr/bin/env python3
"""Build derived files (themed combination sets, nightlife index and guides, top picks) from validated source files.
Usage: python3 -I tools/build_derived.py [repo_root]"""
import json, sys, os, glob, collections
root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(root, *a)
GEN = "2026-12-31"
places = {}
city_names = {}
for f in sorted(glob.glob(P("places/algeria/*.json"))):
    d = json.load(open(f))
    city_names[d["city"]] = d.get("city_name", d["city"])
    for r in d["records"]: places[r["id"]] = r
combos = [c for f in sorted(glob.glob(P("combinations/cities/*.json"))) for c in json.load(open(f))["records"]]
def dump(rel, obj):
    os.makedirs(os.path.dirname(P(rel)), exist_ok=True)
    json.dump(obj, open(P(rel), "w"), ensure_ascii=False, indent=1)

# ---------- themed combination sets ----------
THEMES = {
 "romantic": lambda t: t.startswith("romantic-"),
 "birthdays": lambda t: t in ("celebration-birthday", "celebration-surprise", "celebration-group", "celebration-special-occasion", "celebration-graduation"),
 "friends": lambda t: t.startswith("friends-"),
 "family": lambda t: t.startswith("family-"),
 "tourism": lambda t: t.startswith("tourism-"),
 "solo": lambda t: t.startswith("solo-"),
 "lifestyle": lambda t: t.startswith("lifestyle-"),
}
NIGHT_ROLES = {"nightlife", "nightcap"}
for name, pred in THEMES.items():
    recs = [c for c in combos if any(pred(t) for t in c["template_ids"])]
    dump(f"combinations/{name}.json", {"theme": name, "generated": GEN, "source": "combinations/cities/*.json", "count": len(recs), "records": recs})
evening = [c for c in combos if any(s["role"] in NIGHT_ROLES for s in c["stops"]) or (c["start_time"][:2].isdigit() and int(c["start_time"][:2]) >= 17)]
dump("combinations/evening.json", {"theme": "evening", "generated": GEN, "source": "combinations/cities/*.json", "rule": "contains a nightlife/nightcap stop or starts at/after 17:00", "count": len(evening), "records": evening})

# ---------- scoring ----------
CONF = {"high": 1.0, "medium": 0.7, "low": 0.3}
AE_KEYS = ["architecture", "interior", "view", "landscape", "lighting_evening", "distinctiveness", "photogenic"]
CAT_PRIOR = {"viewpoint": .6, "heritage": .5, "waterfront": .5, "garden": .5, "rooftop": .6, "beach": .5, "nature_park": .5, "religious_site": .5, "fine_dining": .4, "district": .4, "museum": .3, "hotel": .3, "lounge": .3}
def aesthetic(r):
    ae = r.get("aesthetic") or {}
    vals = [ae[k] for k in AE_KEYS if isinstance(ae.get(k), int)]
    if vals:
        top = sorted(vals, reverse=True)[:3]
        return sum(top) / (3 * len(top)), "scored"
    m = r.get("moments") or {}
    s = CAT_PRIOR.get(r["primary_category"], .2) + .15 * sum(bool(m.get(k)) for k in ("view", "sea", "rooftop", "garden", "sunset", "historic", "art"))
    return min(s, .85), "derived_from_category_and_moments"
def evidence_depth(r):
    types = [s["type"] for s in r["sources"]]
    off = any(t in ("official_site", "official_social", "government", "tourism_board") for t in types)
    return min(len(types), 4) / 4 * .7 + (.3 if off else 0)
def base(r):
    a, basis = aesthetic(r)
    return a, basis, CONF[r["verification"]["confidence"]], evidence_depth(r)
def m(r, k): return bool((r.get("moments") or {}).get(k))
def sf(r, *ks): return any(k in (r.get("suitable_for") or []) for k in ks)
def atm(r, *ks): return any(any(k in a for k in ks) for a in (r.get("atmosphere") or []))
NIGHTCATS = {"nightclub", "bar", "lounge", "cabaret", "beach_club", "live_music", "rooftop"}
def ok(r): return r["verification"]["confidence"] in ("high", "medium") and r["verification"].get("operating_status") != "possibly_closed" and not r.get("duplicate_of") and not r.get("rejected")

COLLECTIONS = [
 # id, title, criteria text, eligibility, fit function, scope (None=national or city), max
 ("best-nightclubs-algiers", "Best nightclubs and dance venues in Algiers", "Nightclubs, beach clubs and venues with documented DJs or dancing in the wilaya of Algiers; medium/high confidence and not flagged possibly closed.",
  lambda r: r["city"] == "algiers" and (r["primary_category"] in ("nightclub", "beach_club", "cabaret") or m(r, "dj") or m(r, "dancing")), lambda r: .6 + .2 * m(r, "dj") + .2 * m(r, "dancing"), 10),
 ("best-nightlife-algiers", "Best evenings out in Algiers", "Lounges, bars, rooftops, live-music and dance venues in Algiers; ranked by fit, confidence, evidence depth and setting.",
  lambda r: r["city"] == "algiers" and r["primary_category"] in NIGHTCATS, lambda r: .5 + .2 * m(r, "live_music") + .15 * m(r, "view") + .15 * bool((r.get("hours") or {}).get("late_close")), 12),
 ("best-nightlife-oran", "Best nightlife in Oran", "Clubs, lounges, bars and live-music venues in Oran and Aïn El Turk.",
  lambda r: r["city"] == "oran" and r["primary_category"] in NIGHTCATS, lambda r: .5 + .2 * m(r, "dj") + .2 * m(r, "live_music") + .1 * m(r, "sea"), 12),
 ("best-lounges-oran", "Best lounges in Oran", "Lounge-category venues in Oran; small list, so treat as a starting set.",
  lambda r: r["city"] == "oran" and r["primary_category"] in ("lounge", "rooftop", "bar"), lambda r: .6 + .2 * m(r, "view") + .2 * m(r, "live_music"), 8),
 ("most-beautiful-restaurants", "Most beautiful restaurants", "Restaurants and fine dining where views, interiors or setting are documented; aesthetic weighted double.",
  lambda r: r["primary_category"] in ("restaurant", "fine_dining") and (m(r, "view") or m(r, "sea") or m(r, "terrace") or m(r, "garden") or m(r, "rooftop") or aesthetic(r)[1] == "scored"), lambda r: aesthetic(r)[0], 15),
 ("best-romantic", "Best romantic places", "Places sources or researchers mark suitable for couples, with calm or elegant atmosphere and a view or setting.",
  lambda r: sf(r, "couples", "first_date") and r["primary_category"] not in ("nightclub", "theme_park", "karting", "gaming", "bowling"), lambda r: .4 + .2 * atm(r, "romantic", "intimate", "quiet", "calm", "elegant") + .2 * (m(r, "view") or m(r, "sea")) + .2 * m(r, "sunset"), 15),
 ("best-rooftops", "Best rooftop experiences", "Rooftop venues or places flagged with a rooftop moment.",
  lambda r: r["primary_category"] == "rooftop" or m(r, "rooftop"), lambda r: .6 + .2 * m(r, "view") + .2 * m(r, "sea"), 10),
 ("best-for-birthdays", "Best places for birthdays", "Group-friendly restaurants, lounges and activities; reservations documented scores higher.",
  lambda r: sf(r, "birthdays", "groups") and r["primary_category"] not in ("religious_site", "hiking", "heritage", "museum"), lambda r: .5 + .3 * bool(r.get("reservations")) + .2 * (r["primary_category"] in ("bowling", "karting", "escape_room", "gaming", "lounge", "beach_club")), 12),
 ("best-for-friends", "Best places for friends", "Venues suited to friends and groups: activities, lively terraces, nightlife.",
  lambda r: sf(r, "friends", "groups") and r["primary_category"] not in ("religious_site",), lambda r: .5 + .25 * (r["primary_category"] in NIGHTCATS | {"karting", "bowling", "escape_room", "gaming", "beach", "adventure"}) + .25 * m(r, "terrace"), 15),
 ("best-scenic", "Best scenic locations", "Viewpoints, waterfronts, beaches, gardens and natural sites with documented views.",
  lambda r: r["primary_category"] in ("viewpoint", "waterfront", "beach", "garden", "nature_park", "hiking") or (m(r, "view") and r["record_type"] in ("natural_site", "heritage_site")), lambda r: .3 + .7 * aesthetic(r)[0], 15),
 ("best-sunset", "Best places for sunset", "Places with a documented sunset moment or west/sea-facing views noted in sources.",
  lambda r: m(r, "sunset"), lambda r: .5 + .25 * m(r, "sea") + .25 * m(r, "view"), 12),
 ("best-hidden-gems", "Hidden gems", "Medium/high-confidence places new to Purday's catalogue (no existing_venue_id), outside Algiers, excluding major heritage and religious monuments (which are well known), with a documented view, nature or historic setting and at most three sources. Evidence is thinner by nature.",
  lambda r: not r.get("existing_venue_id") and r["city"] != "algiers" and len(r["sources"]) <= 3 and (m(r, "nature") or m(r, "historic") or m(r, "view")) and r["primary_category"] not in ("hotel", "restaurant", "heritage", "religious_site", "museum"), lambda r: .4 + .6 * aesthetic(r)[0], 15),
 ("best-for-tourists", "Best experiences for first-time visitors", "Heritage, districts, museums and landmarks marked suitable for tourists.",
  lambda r: sf(r, "tourists") and r["primary_category"] in ("heritage", "district", "museum", "religious_site", "viewpoint", "waterfront", "souk", "market"), lambda r: .5 + .3 * m(r, "historic") + .2 * (r["verification"]["confidence"] == "high"), 15),
 ("best-affordable", "Best affordable outings", "Free or budget (price level 0–1) places with a documented reason to go.",
  lambda r: (r.get("price") or {}).get("level") in (0, 1), lambda r: .5 + .5 * aesthetic(r)[0], 15),
 ("best-premium", "Best premium experiences", "Price level 3–4 hotels, fine dining, lounges and spas.",
  lambda r: (r.get("price") or {}).get("level") in (3, 4), lambda r: .5 + .5 * aesthetic(r)[0], 12),
 ("best-family", "Best family outings", "Places suited to families or young children, excluding venues centred on alcohol or nightlife.",
  lambda r: sf(r, "families", "young_children") and r["primary_category"] not in ("nightclub", "bar", "cabaret", "lounge"), lambda r: .5 + .3 * (m(r, "kids") or m(r, "play")) + .2 * (m(r, "garden") or m(r, "nature")), 15),
]
def evidence_strength(items):
    hi = sum(1 for i in items if places[i["place_id"]]["verification"]["confidence"] == "high")
    if len(items) >= 6 and hi >= 3: return "solid"
    if len(items) >= 4: return "moderate"
    return "thin"
def rank(elig, fit, maxn, scope=None):
    out = []
    for r in places.values():
        if not ok(r) or not elig(r): continue
        if scope and r["city"] != scope: continue
        a, basis, c, e = base(r)
        f = max(0, min(fit(r), 1))
        s = round(.35 * f + .25 * a + .25 * c + .15 * e, 4)
        reasons = []
        if r.get("short_reason"): reasons.append(r["short_reason"])
        out.append({"place_id": r["id"], "score": s, "components": {"fit": round(f, 3), "aesthetic": round(a, 3), "aesthetic_basis": basis, "confidence": c, "evidence_depth": round(e, 3)}, "reason": reasons[0] if reasons else None})
    out.sort(key=lambda x: -x["score"])
    # diversity: at most 4 per city in national lists
    if not scope:
        cnt = collections.Counter(); div = []
        for x in out:
            cty = places[x["place_id"]]["city"]
            if cnt[cty] < 4: div.append(x); cnt[cty] += 1
        out = div
    out = out[:maxn]
    for i, x in enumerate(out, 1): x["rank"] = i
    return out
cols = []
for cid, title, crit, elig, fit, maxn in COLLECTIONS:
    scope = "algiers" if cid.endswith("algiers") else ("oran" if cid.endswith("oran") else None)
    items = rank(elig, fit, maxn, scope=scope)
    cols.append({"id": cid, "title": title, "scope": scope or "national", "criteria": crit, "evidence_strength": evidence_strength(items), "count": len(items), "items": items})
# per-city top picks
for city in sorted(city_names):
    items = rank(lambda r: r["primary_category"] not in ("hotel",), lambda r: .5 + .5 * aesthetic(r)[0], 10, scope=city)
    cols.append({"id": f"top-picks-{city}", "title": f"Top picks in {city_names[city]}", "scope": city, "criteria": "Best overall places in the city: confidence, evidence depth, setting and distinctiveness; hotels excluded (listed separately).", "evidence_strength": evidence_strength(items), "count": len(items), "items": items})
# weekend destinations (city level)
wk = []
for city in city_names:
    if city == "algiers": continue
    rs = [r for r in places.values() if r["city"] == city and ok(r)]
    hi = [r for r in rs if r["verification"]["confidence"] == "high" and r["primary_category"] in ("heritage", "viewpoint", "nature_park", "beach", "waterfront", "district", "religious_site", "museum", "hiking", "garden")]
    stays = [r for r in rs if r["primary_category"] == "hotel"]
    dining = [r for r in rs if r["primary_category"] in ("restaurant", "fine_dining", "cafe", "tea_room")]
    score = min(len(hi), 10) / 10 * .6 + min(len(stays), 3) / 3 * .2 + min(len(dining), 5) / 5 * .2
    wk.append({"city": city, "score": round(score, 3), "high_confidence_sights": len(hi), "hotels_recorded": len(stays), "dining_recorded": len(dining), "anchor_place_ids": [r["id"] for r in sorted(hi, key=lambda r: -aesthetic(r)[0])[:4]]})
wk.sort(key=lambda x: -x["score"])
for i, x in enumerate(wk, 1): x["rank"] = i
cols.append({"id": "best-weekend-destinations", "title": "Best weekend destinations", "scope": "national", "criteria": "Cities ranked by depth of high-confidence sights (60%), recorded hotels (20%) and recorded dining (20%). Measures how well Purday can plan a weekend there today, not how good the city is.", "evidence_strength": "moderate", "count": len(wk), "items": wk})
# tonight: dynamic rule + candidate pool
tonight_pool = [r["id"] for r in places.values() if ok(r) and (r["primary_category"] in NIGHTCATS | {"restaurant", "fine_dining", "tea_room", "cafe", "theatre", "cinema"}) and (r.get("hours") or {}).get("text")]
cols.append({"id": "best-places-tonight", "title": "Best places to be tonight", "scope": "per_city_dynamic", "criteria": "Computed at request time: candidates with published hours that are open between now+30min and now+3h, in the user's city, plus events from events/ and nightlife/recurring-events.json happening tonight; ranked by the same score with fit = 0.6 + 0.2 late_close + 0.2 live_music/dj. Static list below is only the candidate pool (places with published hours).", "evidence_strength": "moderate", "count": len(tonight_pool), "candidate_place_ids": tonight_pool, "items": []})
dump("rankings/top-picks.json", {"generated": GEN, "method": "rankings/ranking-methodology.md", "collections": cols})

# ---------- nightlife index + city guides ----------
nl = [r for r in places.values() if r["primary_category"] in NIGHTCATS or r["purday_category"] == "nightlife"]
idx = []
for r in sorted(nl, key=lambda r: (r["city"], -CONF[r["verification"]["confidence"]], r["name"])):
    idx.append({k: r.get(k) for k in ("id", "name", "city", "neighbourhood", "primary_category", "secondary_categories", "atmosphere", "music_entertainment", "suitable_for", "price", "hours", "reservations", "entry_requirements", "dress_code", "alcohol", "links", "existing_venue_id")} | {"location": r["location"], "confidence": r["verification"]["confidence"], "operating_status": r["verification"].get("operating_status"), "last_verified": r["verification"]["last_verified"], "needs_verification": r["verification"].get("needs_verification", []), "source_urls": [s["url"] for s in r["sources"]]})
dump("nightlife/venues.json", {"generated": GEN, "note": "Index of permanent evening/nightlife venues. Full records live in places/algeria/{city}.json under the same id.", "count": len(idx), "records": idx})
rec_ev = json.load(open(P("nightlife/recurring-events.json")))["records"]
os.makedirs(P("nightlife/city-guides"), exist_ok=True)
for city in sorted({r["city"] for r in nl}):
    rs = [x for x in idx if x["city"] == city]
    ev = [e for e in rec_ev if e["city"] == city]
    L = [f"# Evening and nightlife guide: {city_names.get(city, city)}", "", f"Generated {GEN} from places/algeria/{city}.json and nightlife/recurring-events.json. Confidence is per record; 'low' means check before recommending.", "",
         f"{len(rs)} venues ({sum(1 for x in rs if x['confidence']=='high')} high, {sum(1 for x in rs if x['confidence']=='medium')} medium, {sum(1 for x in rs if x['confidence']=='low')} low confidence).", "", "## Venues", "", "| Venue | Type | Area | Music / entertainment | Hours | Confidence | Status |", "|---|---|---|---|---|---|---|"]
    for x in rs:
        L.append(f"| {x['name']} | {x['primary_category']} | {x.get('neighbourhood') or ''} | {(x.get('music_entertainment') or '').replace('|','/')} | {((x.get('hours') or {}).get('text') or 'unknown').replace('|','/')} | {x['confidence']} | {x.get('operating_status') or 'unknown'} |")
    if ev:
        L += ["", "## Recurring nights and seasonal programmes", ""]
        for e in ev:
            L.append(f"- **{e['name']}** ({e['recurrence'].get('typical_period') or e['recurrence']['pattern']}): {e['verification']['confidence']} confidence, {e['verification'].get('status','')}.")
    L += ["", "## What still needs checking", ""]
    needs = collections.Counter(n for x in rs for n in x["needs_verification"])
    for n, c in needs.most_common(8): L.append(f"- {n} ({c} venues)")
    open(P(f"nightlife/city-guides/{city}.md"), "w").write("\n".join(L) + "\n")
print("themes", {k: sum(1 for c in combos if any(v(t) for t in c['template_ids'])) for k, v in THEMES.items()}, "evening", len(evening))
print("collections", len(cols), "nightlife", len(idx))
for c in cols: print(c["id"], c["count"], c["evidence_strength"])
