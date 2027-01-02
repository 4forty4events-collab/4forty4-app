#!/usr/bin/env python3
"""Build staging NDJSON for ingesting the experience-intelligence research into Purday.

Usage:  python3 -I tools/build_ingest.py [repo_root]

Reads (never writes) the research files and writes, under engineering/ingest/:
  venues_updates.ndjson       enrichment patches for rows that already exist (existing_venue_id)
  venues_inserts.ndjson       full new-row payloads (confidence high/medium, no duplicate suspicion)
  venues_review_queue.ndjson  low-confidence / possibly-closed / suspected-duplicate / event-like records
  venue_attributions.ndjson   one row per (venue, field, source) for every venue in updates + inserts
  events_candidates.ndjson    draft rows for public.events from festivals + recurring nights
  summary.json                counts, skips and data issues

Nothing here touches a database. Output is deterministic (sorted, fixed dates, uuid5 ids) and the
script rewrites every output file whole, so running it twice gives byte-identical files.
Standard library only.
"""
import difflib
import glob
import json
import os
import re
import sys
import unicodedata
import uuid

GEN_DATE = "2026-12-31"
CURATED_AT = "2026-12-31T00:00:00Z"
SOURCE_TAG = "research:experience-intelligence"
NS = uuid.uuid5(uuid.NAMESPACE_URL, "purday-research")


def research_uuid(research_id):
    """Deterministic venue/event uuid for a research id (dz-... or ev-...)."""
    return str(uuid.uuid5(NS, research_id))


# --------------------------------------------------------------------------------------------
# Mapping tables (documented in engineering/data-dictionary.md; keep the two in sync)
# --------------------------------------------------------------------------------------------

# research city slug -> production venues.city / events.city display name.
# in_production_list = the value is already used in production (snapshot 2026-12-31).
CITY_DISPLAY = {
    "algiers": ("Algiers", True), "oran": ("Oran", True), "constantine": ("Constantine", True),
    "annaba": ("Annaba", True), "bejaia": ("Béjaïa", True), "tizi-ouzou": ("Tizi Ouzou", True),
    "tipaza": ("Tipaza", True), "boumerdes": ("Boumerdès", True), "setif": ("Sétif", True),
    "tlemcen": ("Tlemcen", True), "ghardaia": ("Ghardaïa", True),
    "blida": ("Blida", False), "jijel": ("Jijel", False), "biskra": ("Biskra", False),
    "djanet": ("Djanet", False), "timimoun": ("Timimoun", False),
    "batna": ("Batna", False), "sidi-bel-abbes": ("Sidi Bel Abbès", False), "bechar": ("Béchar", False),
    "national": (None, False),
}

PROD_CATEGORIES = {"restaurant", "cafe", "travel", "wellness", "outdoor", "hotel", "culture", "sports",
                   "entertainment", "shopping", "tourism", "other", "nightlife"}

PROD_TAGS = {"group", "activity", "sightseeing", "food", "dining", "adventure", "outdoor", "nature",
             "historic", "culture", "casual", "chill", "relax", "cafe", "fun", "stay", "comfort",
             "shopping", "drinks", "party", "nightlife", "social", "intense", "art", "sport",
             "restaurant", "family", "thrill", "wellness", "escape-room"}

# production venues.moments keys in use; research flags outside this set are held back (see below)
PROD_MOMENT_KEYS = {"historic", "notable", "sea", "nature", "view", "art", "local_food", "kind", "garden",
                    "terrace", "setting", "breakfast", "live_music", "walk", "kids", "rooftop", "play",
                    "late_food"}
# research-only flags (dj, dancing, sunset, pool) are not written to venues.moments until product adds
# the keys; they still feed tags, stay in research_records.payload, and are listed per row.
ALLOW_NEW_MOMENT_KEYS = False

# tag mapping: research value -> production tags (all values must be in PROD_TAGS)
TAGS_BY_PRIMARY_CATEGORY = {
    "nightclub": ["nightlife", "party", "social"],
    "lounge": ["nightlife", "chill", "social"],
    "rooftop": ["chill", "social", "sightseeing"],
    "beach_club": ["nightlife", "party", "outdoor", "social"],
    "bar": ["nightlife", "drinks", "social"],
    "live_music": ["nightlife", "fun", "social"],
    "cabaret": ["nightlife", "party", "dining"],
    "restaurant": ["food", "dining", "restaurant"],
    "fine_dining": ["food", "dining", "restaurant", "comfort"],
    "cafe": ["cafe", "chill", "casual"],
    "tea_room": ["cafe", "chill", "relax"],
    "patisserie": ["cafe", "food", "casual"],
    "hotel": ["stay", "comfort"],
    "garden": ["nature", "outdoor", "relax"],
    "viewpoint": ["sightseeing", "outdoor"],
    "waterfront": ["sightseeing", "outdoor", "chill"],
    "beach": ["outdoor", "nature", "relax"],
    "museum": ["culture", "sightseeing"],
    "gallery": ["art", "culture"],
    "heritage": ["historic", "culture", "sightseeing"],
    "religious_site": ["historic", "culture", "sightseeing"],
    "market": ["shopping", "food"],
    "souk": ["shopping", "culture"],
    "adventure": ["adventure", "activity", "outdoor", "thrill"],
    "hiking": ["adventure", "activity", "outdoor", "nature"],
    "nature_park": ["nature", "outdoor"],
    "theme_park": ["fun", "family", "thrill", "activity"],
    "gaming": ["fun", "activity", "group"],
    "bowling": ["fun", "activity", "group", "sport"],
    "karting": ["thrill", "activity", "sport", "fun"],
    "escape_room": ["escape-room", "activity", "group", "fun"],
    "cinema": ["fun", "casual"],
    "theatre": ["culture", "art"],
    "workshop": ["activity", "art"],
    "spa": ["wellness", "relax"],
    "shopping_mall": ["shopping"],
    "festival": ["fun", "culture", "social"],
    "district": ["sightseeing", "culture"],
    "other": [],
}
TAGS_BY_MOMENT = {
    "historic": ["historic"], "nature": ["nature"], "art": ["art"], "local_food": ["food"],
    "kids": ["family"], "garden": ["nature"], "terrace": ["chill"], "breakfast": ["food"],
    "live_music": ["fun"], "dj": ["party", "nightlife"], "dancing": ["party"], "walk": ["outdoor"],
    "play": ["fun", "activity"], "late_food": ["food"], "sea": ["outdoor"], "view": ["sightseeing"],
    "rooftop": ["chill"], "sunset": ["sightseeing"], "pool": ["relax"],
}
TAGS_BY_SUITABLE_FOR = {
    "families": ["family"], "young_children": ["family"], "friends": ["social"], "groups": ["group"],
    "birthdays": ["group", "fun"], "teenagers": ["fun"], "tourists": ["sightseeing"],
    "photography": ["sightseeing"], "students": ["casual"],
    # couples, first_date, solo, seniors, business: no production tag
}
TAGS_BY_ATMOSPHERE = {
    "quiet": ["relax"], "calm": ["relax"], "relaxed": ["chill"], "silent": ["relax"],
    "lively": ["social"], "festive": ["fun", "social"], "party": ["party"], "casual": ["casual"],
    "elegant": ["comfort"], "wild": ["adventure"],
}
TAGS_BY_ALCOHOL = {"serves": ["drinks"]}

# events: research kind -> provisional events.category (venue category vocabulary) and tags
EVENT_CATEGORY_BY_KIND = {
    "music_festival": "entertainment", "film_festival": "culture", "cultural_festival": "culture",
    "religious_festival": "culture", "food_festival": "culture", "arts_festival": "culture",
    "theatre_festival": "culture", "fair": "shopping", "sports_event": "sports",
    "themed_night": "nightlife", "dj_night": "nightlife", "live_music_series": "nightlife",
    "market": "shopping", "other": "other",
}
EVENT_TAGS_BY_KIND = {
    "music_festival": ["fun", "social", "culture"], "film_festival": ["culture", "art"],
    "cultural_festival": ["culture", "fun"], "religious_festival": ["culture"],
    "food_festival": ["food", "fun"], "arts_festival": ["art", "culture"],
    "theatre_festival": ["culture", "art"], "fair": ["shopping", "culture"], "sports_event": ["sport"],
    "themed_night": ["nightlife", "social", "fun"], "dj_night": ["nightlife", "party", "social"],
    "live_music_series": ["nightlife", "social", "fun"], "market": ["shopping"], "other": [],
}
EVENT_SOURCE_PREFERENCE = ["official", "programme_pdf", "press_release", "official_tourism", "unesco",
                           "official_intl_org", "official_embassy", "official_university",
                           "event_organiser", "event_listing", "state_press", "press_aggregator_aps",
                           "press", "travel_guide", "directory", "encyclopedia", "blog"]

# evidence field name (research) -> production column it backs (else the research name is kept)
ATTRIBUTION_FIELD = {
    "location": "location", "hours": "hours", "price": "price_level", "category": "category",
    "address": "address", "links": "website",
}

PRICE_ESTIMATE_STATUSES = {"estimate", "inference"}

# words ignored when matching names for duplicate suspicion (city names and generic venue words)
GENERIC_NAME_WORDS = {"alger", "algiers", "oran", "constantine", "annaba", "bejaia", "setif", "tlemcen", "tipaza",
                      "boumerdes", "ghardaia", "blida", "jijel", "biskra", "djanet", "timimoun", "tizi", "ouzou",
                      "hotel", "restaurant", "plage", "beach", "cafe", "club", "lounge", "garden", "jardin"}


# --------------------------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------------------------

def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def norm_name(s):
    s = unicodedata.normalize("NFKD", (s or "").lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"\([^)]*\)", " ", s)  # drop "(Hotel X)" qualifiers
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def haversine_km(a_lat, a_lng, b_lat, b_lng):
    from math import radians, sin, cos, asin, sqrt
    dlat, dlng = radians(b_lat - a_lat), radians(b_lng - a_lng)
    h = sin(dlat / 2) ** 2 + cos(radians(a_lat)) * cos(radians(b_lat)) * sin(dlng / 2) ** 2
    return 2 * 6371.0 * asin(sqrt(h))


def instagram_handle(url):
    if not url:
        return None
    m = re.search(r"instagram\.com/([A-Za-z0-9_.]+)", url)
    if m:
        return m.group(1).rstrip(".")
    u = url.strip().lstrip("@")
    return u if re.fullmatch(r"[A-Za-z0-9_.]+", u) else None


def research_flags(rec):
    return sorted(k for k, v in (rec.get("moments") or {}).items() if v is True)


def moments_payload(rec):
    """(moments jsonb for production, held-back research-only flags)."""
    flags = research_flags(rec)
    keep = [f for f in flags if ALLOW_NEW_MOMENT_KEYS or f in PROD_MOMENT_KEYS]
    held = [f for f in flags if f not in keep]
    if not keep:
        return None, held
    src = rec["sources"][0]["url"] if rec.get("sources") else None
    out = {f: True for f in keep}
    out["why"] = [{"on": rec["verification"]["last_verified"], "from": src, "field": f} for f in keep]
    return out, held


def tags_for(rec):
    tags = set(TAGS_BY_PRIMARY_CATEGORY.get(rec["primary_category"], []))
    for f in research_flags(rec):
        tags.update(TAGS_BY_MOMENT.get(f, []))
    for s in rec.get("suitable_for") or []:
        tags.update(TAGS_BY_SUITABLE_FOR.get(s, []))
    for a in rec.get("atmosphere") or []:
        tags.update(TAGS_BY_ATMOSPHERE.get(a, []))
    tags.update(TAGS_BY_ALCOHOL.get(rec.get("alcohol"), []))
    bad = tags - PROD_TAGS
    assert not bad, f"tag mapping produced non-vocabulary tags {bad}"
    return sorted(tags)


def hours_payload(rec):
    h = rec.get("hours") or {}
    if h.get("text") is None and h.get("opening_days") is None:
        return None
    return {"text": h.get("text"), "days": h.get("opening_days"), "late_close": h.get("late_close")}


def price_status(rec):
    return ((rec.get("evidence") or {}).get("price") or {}).get("status")


def price_is_estimated(rec):
    st = price_status(rec)
    if st in PRICE_ESTIMATE_STATUSES:
        return True
    # a price level with no price evidence at all is unsourced: treat as an estimate
    return st is None and (rec.get("price") or {}).get("level") is not None


# --------------------------------------------------------------------------------------------
# main build
# --------------------------------------------------------------------------------------------

def build(root):
    P = lambda *a: os.path.join(root, *a)
    out_dir = P("engineering", "ingest")
    os.makedirs(out_dir, exist_ok=True)

    places = {}
    for f in sorted(glob.glob(P("places", "algeria", "*.json"))):
        for r in load(f)["records"]:
            places[r["id"]] = r
    descs = {}
    for f in sorted(glob.glob(P("content", "place-descriptions", "*.json"))):
        for d in load(f)["records"]:
            descs[d["place_id"]] = d
    catalogue = {}
    for f in sorted(glob.glob(P("engineering", "existing-catalogue", "*.json"))):
        for row in load(f):
            catalogue[row["id"]] = row

    issues = []          # data issues, human readable, deterministic order
    skipped = []         # {"research_id","file","reason"}

    # ---- duplicate suspicion for records without existing_venue_id ----
    cat_by_name = {}
    for row in catalogue.values():
        cat_by_name.setdefault(norm_name(row["name"]), []).append(row)
    cat_with_coords = [r for r in catalogue.values() if r.get("latitude") is not None and r.get("longitude") is not None]

    def duplicate_suspects(rec):
        hits = []
        n = norm_name(rec["name"])
        for row in cat_by_name.get(n, []):
            hits.append({"venue_id": row["id"], "name": row["name"], "city": row["city"], "why": "same normalised name"})
        lat, lng = rec["location"].get("lat"), rec["location"].get("lng")
        if lat is not None:
            for row in cat_with_coords:
                if row["id"] in {h["venue_id"] for h in hits}:
                    continue
                d = haversine_km(lat, lng, row["latitude"], row["longitude"])
                other = norm_name(row["name"])
                ratio = difflib.SequenceMatcher(None, n, other).ratio()
                shared = ({t for t in n.split() if len(t) >= 4} & {t for t in other.split() if len(t) >= 4}) - GENERIC_NAME_WORDS
                # same pin (<=50 m) sharing a distinctive word, or close by (<=300 m) with a clearly similar name
                if (d <= 0.05 and shared) or (d <= 0.3 and ratio >= 0.7):
                    hits.append({"venue_id": row["id"], "name": row["name"], "city": row["city"],
                                 "why": f"within {round(d * 1000)} m and similar name"})
        return sorted(hits, key=lambda h: h["venue_id"])

    updates, inserts, review, attributions = [], [], [], []
    venue_for_place = {}   # research id -> venue uuid that will exist after ingest (updates + inserts)
    category_mismatch = []

    for rid in sorted(places):
        rec = places[rid]
        ver = rec["verification"]
        conf = ver["confidence"]
        ops = ver.get("operating_status")
        desc = descs.get(rid)
        en_desc = (desc or {}).get("en", {}).get("description")
        moments, held_flags = moments_payload(rec)
        tags = tags_for(rec)
        hours = hours_payload(rec)
        website = (rec.get("links") or {}).get("website")
        insta = instagram_handle((rec.get("links") or {}).get("instagram"))
        plevel = (rec.get("price") or {}).get("level")

        if rec.get("existing_venue_id"):
            vid = rec["existing_venue_id"]
            snap = catalogue.get(vid)
            if snap is None:
                issues.append(f"{rid}: existing_venue_id {vid} not found in engineering/existing-catalogue snapshot")

            def snap_state(col):
                if snap is None or col not in snap:
                    return "not_in_snapshot"
                return "null" if snap[col] in (None, "") else "set"

            fields = {}
            if en_desc:
                fields["description"] = {"value": en_desc, "merge_policy": "fill_if_null", "snapshot": "not_in_snapshot"}
            if hours:
                fields["hours"] = {"value": hours, "merge_policy": "fill_if_null", "snapshot": "not_in_snapshot"}
            if website:
                fields["website"] = {"value": website, "merge_policy": "fill_if_null", "snapshot": snap_state("website")}
            if insta:
                fields["contact_instagram"] = {"value": insta, "merge_policy": "fill_if_null", "snapshot": snap_state("contact_instagram")}
            if moments:
                fields["moments"] = {"value": moments, "merge_policy": "jsonb_flags_union_append_why", "snapshot": "not_in_snapshot"}
            if tags:
                fields["tags"] = {"value": tags, "merge_policy": "array_union", "snapshot": "not_in_snapshot"}
            if plevel is not None:
                fields["price_level"] = {"value": plevel, "merge_policy": "fill_if_null", "snapshot": "not_in_snapshot",
                                         "price_estimated": price_is_estimated(rec)}
            suggest = {}
            if snap and snap.get("category") != rec["purday_category"]:
                suggest["category"] = {"value": rec["purday_category"], "production_snapshot": snap.get("category"),
                                       "merge_policy": "suggest_only"}
                category_mismatch.append(rid)
            lat, lng, prec = rec["location"].get("lat"), rec["location"].get("lng"), rec["location"]["precision"]
            if lat is not None:
                coord = {"value": {"latitude": lat, "longitude": lng, "precision": prec},
                         "production_snapshot": None if snap is None or "latitude" not in snap
                         else {"latitude": snap.get("latitude"), "longitude": snap.get("longitude")}}
                if prec == "exact":
                    coord["merge_policy"] = "fill_if_null_pair"
                    fields["coordinates"] = coord | {"snapshot": "not_in_snapshot" if snap is None or "latitude" not in snap
                                                     else ("null" if snap.get("latitude") is None else "set")}
                else:
                    coord["merge_policy"] = "suggest_only"
                    suggest["coordinates"] = coord
            blockers = []
            if conf == "low":
                blockers.append("confidence_low")
            if ops == "possibly_closed":
                blockers.append("possibly_closed")
            if rec.get("duplicate_of"):
                blockers.append("duplicate_of:" + rec["duplicate_of"])
            if rec.get("rejected"):
                blockers.append("rejected")
            updates.append({
                "venue_id": vid, "research_id": rid, "confidence": conf, "operating_status": ops,
                "last_verified": ver["last_verified"], "auto_apply": not blockers, "auto_apply_blockers": blockers,
                "held_moment_flags": held_flags, "fields": fields, "suggest": suggest,
                "merge_policy_legend": "fill_if_null: COALESCE(col, value); array_union: existing ∪ value; "
                                       "jsonb_flags_union_append_why: true flags OR-ed in, why[] appended; "
                                       "fill_if_null_pair: both lat/lng only when both null; suggest_only: reviewer decides",
            })
            venue_for_place[rid] = vid
            continue

        # ---- new record ----
        vid = research_uuid(rid)
        lat, lng = rec["location"].get("lat"), rec["location"].get("lng")
        city_name, city_known = CITY_DISPLAY.get(rec["city"], (None, False))
        n_sources = len(rec.get("sources") or [])
        is_stub = lat is None or (conf == "medium" and n_sources < 2)
        row = {
            "id": vid,
            "name": rec["name"],
            "description": en_desc,
            "category": rec["purday_category"],
            "address": rec.get("address"),
            "city": city_name,
            "latitude": lat,
            "longitude": lng,
            "market": "DZ",
            "tags": tags,
            "is_stub": is_stub,
            "price_level": plevel,
            "hours": hours,
            "website": website,
            "contact_instagram": insta,
            "moments": moments,
            "source": SOURCE_TAG,
            "price_estimated": price_is_estimated(rec),
            "duration_days": 1,
            "is_featured": False,
            "community_review_count": 0,
            "needs_review": True,
            "last_curated_at": CURATED_AT,
        }
        flags = []
        if lat is None:
            flags.append("no_coordinates")
        elif rec["location"]["precision"] != "exact":
            flags.append(f"coordinates_{rec['location']['precision']}")
        if not rec.get("address"):
            flags.append("no_address")
        if not en_desc:
            flags.append("no_description")
        if not city_known:
            flags.append("city_display_name_new_to_production")
        if hours is None:
            flags.append("no_hours")
        if held_flags:
            flags.append("held_moment_flags:" + ",".join(held_flags))
        reasons = []
        if conf == "low":
            reasons.append("confidence_low")
        if ops == "possibly_closed":
            reasons.append("possibly_closed")
        if rec.get("duplicate_of"):
            reasons.append("research_duplicate_of_record")
        if rec.get("rejected"):
            reasons.append("research_rejected")
        if rec["record_type"] == "recurring_event":
            reasons.append("record_type_recurring_event_may_belong_in_events")
        suspects = duplicate_suspects(rec)
        if suspects:
            reasons.append("possible_duplicate_of_existing_venue")
        entry = {"research_id": rid, "venue_id": vid, "confidence": conf, "operating_status": ops,
                 "record_type": rec["record_type"], "last_verified": ver["last_verified"],
                 "needs_verification": ver.get("needs_verification", []), "flags": flags, "row": row}
        if reasons:
            entry["review_reasons"] = reasons
            entry["duplicate_suspects"] = suspects
            entry["source_urls"] = [s["url"] for s in rec.get("sources", [])]
            review.append(entry)
        else:
            inserts.append(entry)
            venue_for_place[rid] = vid

    # ---- attributions (only for venues that will exist) ----
    seen = set()
    for rid in sorted(venue_for_place):
        rec = places[rid]
        vid = venue_for_place[rid]
        src = {s["id"]: s for s in rec.get("sources", [])}
        cited = set()

        def add(field, s, licence=None, ref=None, credit=None):
            key = (vid, field, ref or s["url"])
            if key in seen:
                return
            seen.add(key)
            attributions.append({
                "venue_id": vid, "field": field, "source": s.get("type", "other"),
                "source_ref": ref or s["url"], "licence": licence,
                "retrieved_at": f"{s['accessed']}T00:00:00Z", "credit": credit if credit is not None else s.get("title"),
                "research_id": rid,
            })

        for efield in sorted(rec.get("evidence") or {}):
            ev = rec["evidence"][efield]
            for sid in ev.get("source_ids") or []:
                if sid in src:
                    cited.add(sid)
                    add(ATTRIBUTION_FIELD.get(efield, efield), src[sid])
                else:
                    issues.append(f"{rid}: evidence.{efield} cites missing source {sid}")
        d = descs.get(rid)
        if d:
            for sid in d.get("basis_source_ids") or []:
                if sid in src:
                    cited.add(sid)
                    add("description", src[sid])
        for sid in sorted(src):
            if sid not in cited:
                add("general", src[sid])
        for img in rec.get("images") or []:
            add("image", {"type": img.get("source") or "image", "url": img["url"], "accessed": rec["verification"]["last_verified"]},
                licence=img.get("rights"), ref=img.get("page_url") or img["url"], credit=img.get("attribution"))

    # ---- events ----
    events = []
    for fn in ("events/festivals.json", "nightlife/recurring-events.json"):
        for e in sorted(load(P(fn))["records"], key=lambda x: x["id"]):
            ver = e["verification"]
            if ver.get("status") == "discontinued":
                skipped.append({"research_id": e["id"], "file": fn, "reason": "verification.status discontinued"})
                continue
            city_name, city_known = CITY_DISPLAY.get(e["city"], (None, False))
            flags = []
            if e["city"] not in CITY_DISPLAY:
                flags.append(f"unknown_city_slug:{e['city']}")
                issues.append(f"{e['id']}: city slug '{e['city']}' has no display-name mapping")
            elif city_name is None:
                flags.append("national_event_no_city")
            elif not city_known:
                flags.append("city_display_name_new_to_production")
            venue_id = None
            vp = e.get("venue_place_id")
            if vp:
                if vp in venue_for_place:
                    venue_id = venue_for_place[vp]
                elif vp in places:
                    flags.append("venue_in_review_queue")
                else:
                    flags.append("venue_place_id_unknown")
                    issues.append(f"{e['id']}: venue_place_id {vp} not in places")
            if ver["confidence"] == "low":
                flags.append("confidence_low")
            if ver.get("status") == "uncertain":
                flags.append("status_uncertain")
            srcs = e.get("sources") or []
            pref = {t: i for i, t in enumerate(EVENT_SOURCE_PREFERENCE)}
            best = sorted(enumerate(srcs), key=lambda p: (pref.get(p[1].get("type"), 99), p[0]))[0][1] if srcs else None
            tags = set(EVENT_TAGS_BY_KIND.get(e["kind"], []))
            if any("famil" in a.lower() for a in e.get("audience") or []):
                tags.add("family")
            assert not (tags - PROD_TAGS)
            booking = None
            for k in ("booking", "tickets"):
                if (e.get("links") or {}).get(k):
                    booking = e["links"][k]
            events.append({
                "research_id": e["id"], "source_file": fn, "confidence": ver["confidence"],
                "verification_status": ver.get("status"), "flags": flags,
                "recurrence": e.get("recurrence"), "venue_place_id": vp, "venue_name": e.get("venue_name"),
                "needs_verification": ver.get("needs_verification", []),
                "row": {
                    "id": research_uuid(e["id"]),
                    "title": e["name"],
                    "description": e.get("description"),
                    "category": EVENT_CATEGORY_BY_KIND.get(e["kind"], "other"),
                    "start_time": None,
                    "end_time": None,
                    "city": city_name,
                    "market": "DZ",
                    "tags": sorted(tags),
                    "source_url": best["url"] if best else None,
                    "source_name": (best.get("title") if best else None),
                    "status": "draft",
                    "last_verified_at": f"{ver['last_verified']}T00:00:00Z",
                    "venue_id": venue_id,
                    "booking_url": booking,
                },
            })

    # ---- data issues that need a human ----
    no_coord_inserts = [x["research_id"] for x in inserts if "no_coordinates" in x["flags"]]
    no_addr_inserts = [x["research_id"] for x in inserts if "no_address" in x["flags"]]
    if no_coord_inserts:
        issues.append(f"{len(no_coord_inserts)} insert rows have no coordinates (is_stub=true, location geography stays null; "
                      "planner cannot place them on a route)")
    if no_addr_inserts:
        issues.append(f"{len(no_addr_inserts)} insert rows have no address")
    if category_mismatch:
        issues.append(f"{len(category_mismatch)} existing rows where research purday_category differs from the production "
                      "snapshot category (emitted as suggest_only, never auto-applied)")
    dups = [x for x in review if "possible_duplicate_of_existing_venue" in x["review_reasons"]]
    if dups:
        issues.append(f"{len(dups)} new records look like duplicates of existing catalogue rows (sent to review queue): "
                      + ", ".join(x["research_id"] for x in dups))
    held = sorted({f for x in updates for f in x["held_moment_flags"]} | {f for x in inserts + review for fl in x["flags"]
                                                                           if fl.startswith("held_moment_flags:")
                                                                           for f in fl.split(":", 1)[1].split(",")})
    if held:
        issues.append("research moment flags not in production moments vocabulary were held back: " + ", ".join(held))
    tmpl = load(P("templates", "occasions.json"))
    pc_enum = set(load(P("schemas", "place.schema.json"))["properties"]["primary_category"]["enum"])
    for t in tmpl["templates"]:
        for c in t["preferred_categories"] + t["excluded_categories"]:
            if c not in pc_enum:
                issues.append(f"templates/occasions.json {t['id']}: category '{c}' is not a primary_category value (ignored by planner)")
    if not os.path.exists(P("rankings", "ranking-methodology.md")):
        issues.append("rankings/top-picks.json points to rankings/ranking-methodology.md, which does not exist in the package")
    no_hours_inserts = sum(1 for x in inserts if "no_hours" in x["flags"])

    # ---- write ----
    def write_ndjson(name, rows):
        with open(os.path.join(out_dir, name), "w", encoding="utf-8", newline="\n") as fh:
            for r in rows:
                fh.write(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n")

    updates.sort(key=lambda x: x["research_id"])
    inserts.sort(key=lambda x: x["research_id"])
    review.sort(key=lambda x: x["research_id"])
    attributions.sort(key=lambda x: (x["venue_id"], x["field"], x["source_ref"]))
    events.sort(key=lambda x: x["research_id"])
    write_ndjson("venues_updates.ndjson", updates)
    write_ndjson("venues_inserts.ndjson", inserts)
    write_ndjson("venues_review_queue.ndjson", review)
    write_ndjson("venue_attributions.ndjson", attributions)
    write_ndjson("events_candidates.ndjson", events)

    def count_by(rows, key):
        out = {}
        for r in rows:
            k = key(r)
            out[k] = out.get(k, 0) + 1
        return dict(sorted(out.items(), key=lambda kv: str(kv[0])))

    reason_counts = {}
    for x in review:
        for r in x["review_reasons"]:
            reason_counts[r] = reason_counts.get(r, 0) + 1
    summary = {
        "generated": GEN_DATE,
        "generator": "tools/build_ingest.py",
        "uuid_namespace": {"base": "uuid5(NAMESPACE_URL, 'purday-research')", "value": str(NS)},
        "inputs": {
            "place_records": len(places),
            "place_records_with_existing_venue_id": sum(1 for r in places.values() if r.get("existing_venue_id")),
            "place_descriptions": len(descs),
            "existing_catalogue_rows": len(catalogue),
            "event_records": sum(len(load(P(fn))["records"]) for fn in ("events/festivals.json", "nightlife/recurring-events.json")),
        },
        "outputs": {
            "venues_updates": len(updates),
            "venues_updates_auto_apply": sum(1 for x in updates if x["auto_apply"]),
            "venues_updates_blocked": sum(1 for x in updates if not x["auto_apply"]),
            "venues_updates_field_counts": count_by([f for x in updates for f in x["fields"]], lambda f: f),
            "venues_updates_suggestions": count_by([f for x in updates for f in x["suggest"]], lambda f: f),
            "venues_inserts": len(inserts),
            "venues_inserts_by_confidence": count_by(inserts, lambda x: x["confidence"]),
            "venues_inserts_by_city": count_by(inserts, lambda x: x["row"]["city"]),
            "venues_inserts_by_category": count_by(inserts, lambda x: x["row"]["category"]),
            "venues_inserts_is_stub": sum(1 for x in inserts if x["row"]["is_stub"]),
            "venues_inserts_no_coordinates": len(no_coord_inserts),
            "venues_inserts_no_address": len(no_addr_inserts),
            "venues_inserts_no_hours": no_hours_inserts,
            "venues_review_queue": len(review),
            "venues_review_queue_reasons": dict(sorted(reason_counts.items())),
            "venue_attributions": len(attributions),
            "venue_attributions_by_field": count_by(attributions, lambda x: x["field"]),
            "events_candidates": len(events),
            "events_candidates_with_venue_id": sum(1 for x in events if x["row"]["venue_id"]),
            "events_candidates_by_confidence": count_by(events, lambda x: x["confidence"]),
        },
        "skipped": skipped,
        "data_issues": issues,
    }
    with open(os.path.join(out_dir, "summary.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(summary, fh, ensure_ascii=False, indent=1, sort_keys=True)
        fh.write("\n")
    return summary


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    s = build(root)
    print(json.dumps(s["outputs"], ensure_ascii=False, indent=1))
    print(f"skipped {len(s['skipped'])}; data issues {len(s['data_issues'])}")


if __name__ == "__main__":
    main()
