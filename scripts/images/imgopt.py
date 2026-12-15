#!/usr/bin/env python3
"""Purday image optimisation pipeline (R2).

Originals are never modified: every derivative is written under
derivatives/<variant>/<original key minus extension>.webp, through the
image-derivatives edge function, which refuses any other key.

  python scripts/images/imgopt.py inventory <refs.json> <outdir>
  python scripts/images/imgopt.py generate  <refs.json> <outdir> [--workers N] [--limit N]
  python scripts/images/imgopt.py report    <refs.json> <outdir>

refs.json: [{u, cols[], venue_category, refs}] - every distinct R2 URL the database
references, exported read-only (see docs/image-optimisation/README.md).

Needs Pillow with WebP, the project .env (public Supabase URL + anon key), and
IMGOPT_TOKEN_FILE pointing at a file with IMAGE_DERIVATIVES_TOKEN=<token>.
"""
import csv, hashlib, io, json, os, re, sys, threading, time, urllib.error, urllib.request
import concurrent.futures as cf
import xml.etree.ElementTree as ET

from PIL import Image, ImageOps

VARIANTS = {"w800": 800, "w1600": 1600}
QUALITY = {"w800": 78, "w1600": 82}
WORTHWHILE = 0.90  # a derivative must be <= 90% of the original's bytes to be used
UA = {"User-Agent": "purday-imgopt/1"}
MANIFEST_FIELDS = [
    "source_key", "category", "venue_category", "columns", "orig_format", "orig_w", "orig_h", "orig_bytes",
    "variant", "deriv_key", "deriv_w", "deriv_h", "deriv_bytes", "deriv_sha256", "upscale_avoided",
    "worthwhile", "status", "reason", "verified_public",
]
Image.MAX_IMAGE_PIXELS = 80_000_000


def env():
    vals = {}
    for line in open(".env", encoding="utf-8"):
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            vals[k.strip()] = v.strip().strip('"')
    tok = open(os.environ["IMGOPT_TOKEN_FILE"]).read().strip().split("=", 1)[1]
    return vals["EXPO_PUBLIC_SUPABASE_URL"].rstrip("/") + "/functions/v1/image-derivatives", vals["EXPO_PUBLIC_SUPABASE_ANON_KEY"], tok


FN, ANON, TOKEN = (None, None, None)


def call(body, tries=4):
    h = {"Authorization": "Bearer " + ANON, "apikey": ANON, "content-type": "application/json", "x-derivatives-token": TOKEN}
    for i in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(FN, data=json.dumps(body).encode(), headers=h), timeout=90)
            return json.loads(r.read())
        except Exception as e:
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


def http(url, method="GET", data=None, headers=None, tries=4, timeout=180):
    for i in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers={**UA, **(headers or {})}), timeout=timeout)
            return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 or i == tries - 1:
                return e.code, dict(e.headers or {}), e.read()
        except Exception:
            if i == tries - 1:
                raise
        time.sleep(2 * (i + 1))


def key_of(url):
    return re.sub(r"^https://[^/]+/", "", url)


def base_of(url):
    return re.match(r"^https://[^/]+", url).group(0)


def category_of(cols):
    c = set(cols)
    if "venues.cover_image_url" in c:
        return "venue_cover"
    if "venues.image_urls" in c:
        return "venue_gallery"
    if "events.cover_image_url" in c or "premium_drops.cover_image_url" in c:
        return "event_cover"
    if c & {"posts.photo_urls", "reviews.photo_urls", "stories.media_url"}:
        return "user_upload_post"
    if "profiles.avatar_url" in c:
        return "user_upload_avatar"
    if "merch_products.images" in c:
        return "merch"
    return "other"


# ---------------------------------------------------------------- inventory
def inventory(refs_path, out):
    rows = json.load(open(refs_path))
    referenced = {key_of(r["u"]) for r in rows}
    objs, token = [], None
    ns = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}
    while True:
        signed = call({"op": "sign_list", **({"continuation_token": token} if token else {})})["url"]
        st, _, body = http(signed)
        if st != 200:
            raise SystemExit(f"list failed {st}: {body[:200]}")
        root = ET.fromstring(body)
        for c in root.findall("s:Contents", ns):
            objs.append((c.find("s:Key", ns).text, int(c.find("s:Size", ns).text), c.find("s:LastModified", ns).text))
        if root.findtext("s:IsTruncated", namespaces=ns) == "true":
            token = root.findtext("s:NextContinuationToken", namespaces=ns)
        else:
            break
    with open(os.path.join(out, "bucket-inventory.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["key", "bytes", "last_modified", "referenced_by_db"])
        for k, n, lm in sorted(objs):
            w.writerow([k, n, lm, "yes" if k in referenced else "no"])
    by = {}
    for k, n, _ in objs:
        top = k.split("/")[0]
        ext = k.rsplit(".", 1)[-1].lower() if "." in k else ""
        g = by.setdefault((top, ext, k in referenced), [0, 0])
        g[0] += 1
        g[1] += n
    summary = {"objects": len(objs), "bytes": sum(n for _, n, _ in objs),
               "groups": [{"prefix": p, "ext": e, "referenced": r, "objects": v[0], "bytes": v[1]} for (p, e, r), v in sorted(by.items())],
               "referenced_missing_from_bucket": sorted(referenced - {k for k, _, _ in objs})}
    json.dump(summary, open(os.path.join(out, "bucket-inventory-summary.json"), "w"), indent=1)
    print(json.dumps({k: v for k, v in summary.items() if k != "groups"}, indent=1))
    for g in summary["groups"]:
        print(g)


# ---------------------------------------------------------------- generate
def encode(im, width, quality, icc):
    w, h = im.size
    upscale_avoided = w <= width
    if not upscale_avoided:
        im = im.resize((width, max(1, round(h * width / w))), Image.LANCZOS)
    buf = io.BytesIO()
    kw = {"quality": quality, "method": 6}
    if icc:
        kw["icc_profile"] = icc
    im.save(buf, "WEBP", **kw)  # no exif= : metadata (incl. GPS) is not carried over
    return buf.getvalue(), im.size, upscale_avoided


SOURCE_RE = re.compile(r"^listings/(?:google/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$")


def process(row, done, lock, writer, fh):
    url = row["u"]
    src = key_of(url)
    cat = category_of(row["cols"])
    common = {"source_key": src, "category": cat, "venue_category": row.get("venue_category") or "",
              "columns": "|".join(sorted(row["cols"]))}
    todo = [v for v in VARIANTS if (src, v) not in done]
    if not todo:
        return
    results = []
    if not SOURCE_RE.match(src):  # same rule as the edge function: fail before downloading
        with lock:
            for v in todo:
                writer.writerow({**{k: "" for k in MANIFEST_FIELDS}, **common, "variant": v, "status": "skipped",
                                 "reason": "key does not match an original's naming pattern", "verified_public": 0})
            fh.flush()
        return
    try:
        st, hdr, data = http(url)
        if st != 200:
            raise RuntimeError(f"original HTTP {st}")
        im = Image.open(io.BytesIO(data))
        fmt = im.format
        im.load()
        icc = im.info.get("icc_profile")
        im = ImageOps.exif_transpose(im)  # bake in orientation; EXIF itself is dropped
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA" if ("A" in im.getbands() or "transparency" in im.info) else "RGB")
        ow, oh = im.size
        enc = {}
        for v in todo:
            b, size, ups = encode(im, VARIANTS[v], QUALITY[v], icc)
            enc[v] = (b, size, ups)
        signed = call({"op": "sign_put", "items": [{"source_key": src, "variant": v, "ext": "webp"} for v in todo]})["items"]
        for s in signed:
            v = s["variant"]
            b, (dw, dh), ups = enc[v]
            st, _, resp = http(s["url"], method="PUT", data=b, headers={"content-type": s["content_type"], "cache-control": s["cache_control"]})
            rec = {**common, "orig_format": fmt, "orig_w": ow, "orig_h": oh, "orig_bytes": len(data), "variant": v,
                   "deriv_key": s["key"], "deriv_w": dw, "deriv_h": dh, "deriv_bytes": len(b),
                   "deriv_sha256": hashlib.sha256(b).hexdigest(), "upscale_avoided": int(ups),
                   "worthwhile": int(len(b) <= len(data) * WORTHWHILE)}
            if st != 200:
                results.append({**rec, "status": "failed", "reason": f"upload HTTP {st}: {resp[:120]!r}", "verified_public": 0})
                continue
            # Verify through the public URL: bytes identical and decodable at the expected size.
            pst, phdr, pdata = http(base_of(url) + "/" + s["key"])
            ok = pst == 200 and hashlib.sha256(pdata).hexdigest() == rec["deriv_sha256"]
            if ok:
                chk = Image.open(io.BytesIO(pdata))
                ok = chk.size == (dw, dh) and chk.format == "WEBP"
            results.append({**rec, "status": "ok" if ok else "failed",
                            "reason": "" if ok else f"public verify failed (HTTP {pst})", "verified_public": int(ok)})
    except Exception as e:
        for v in todo:
            results.append({**common, "variant": v, "status": "failed", "reason": f"{type(e).__name__}: {e}"[:200], "verified_public": 0})
    with lock:
        for r in results:
            writer.writerow({k: r.get(k, "") for k in MANIFEST_FIELDS})
        fh.flush()


def generate(refs_path, out, workers=16, limit=None):
    rows = json.load(open(refs_path))
    if limit:
        rows = rows[:limit]
    path = os.path.join(out, "manifest.csv")
    done = set()
    if os.path.exists(path):
        for r in csv.DictReader(open(path, encoding="utf-8")):
            if r["status"] == "ok":
                done.add((r["source_key"], r["variant"]))
    new = not os.path.exists(path)
    fh = open(path, "a", newline="", encoding="utf-8")
    writer = csv.DictWriter(fh, fieldnames=MANIFEST_FIELDS)
    if new:
        writer.writeheader()
    lock = threading.Lock()
    t0 = time.time()
    n = 0
    with cf.ThreadPoolExecutor(workers) as ex:
        futs = [ex.submit(process, r, done, lock, writer, fh) for r in rows]
        for f in cf.as_completed(futs):
            n += 1
            if n % 50 == 0:
                print(f"{n}/{len(rows)} originals in {int(time.time() - t0)}s", flush=True)
    fh.close()
    print("done", n, "originals", int(time.time() - t0), "s")


# ---------------------------------------------------------------- report
def mb(n):
    return n / 1_000_000


def gb(n):
    return n / 1_000_000_000


def report(refs_path, out):
    rows = list(csv.DictReader(open(os.path.join(out, "manifest.csv"), encoding="utf-8")))
    inv = json.load(open(os.path.join(out, "bucket-inventory-summary.json")))
    refs = json.load(open(refs_path))
    # Last record per (source, variant) wins (a resumed run may append retries).
    last = {}
    for r in rows:
        last[(r["source_key"], r["variant"])] = r
    recs = list(last.values())
    ok = [r for r in recs if r["status"] == "ok" and r["verified_public"] == "1"]
    failed = [r for r in recs if r not in ok]
    sources = {key_of(r["u"]): r for r in refs}
    orig_bytes = {}
    for r in recs:
        if r.get("orig_bytes"):
            orig_bytes[r["source_key"]] = int(r["orig_bytes"])
    processed = {r["source_key"] for r in recs if r.get("orig_bytes")}
    fully_ok = {s for s in processed if all((s, v) in last and last[(s, v)] in ok for v in VARIANTS)}
    unprocessed = sorted(set(sources) - processed)

    O = sum(orig_bytes[s] for s in processed)
    D = {v: sum(int(r["deriv_bytes"]) for r in ok if r["variant"] == v) for v in VARIANTS}
    Dall = sum(D.values())

    # The variant each context will actually serve: the derivative when it is a worthwhile
    # saving, otherwise the original stays in place.
    def served(src, v):
        r = last.get((src, v))
        if r in ok and r["worthwhile"] == "1":
            return int(r["deriv_bytes"]), True
        return orig_bytes.get(src, 0), False

    L = []
    w = L.append
    w("# Image optimisation report\n")
    w(f"Generated {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())} from `manifest.csv` and `bucket-inventory.csv` in this folder. Every figure is measured (bytes from R2 / encoder output, dimensions from decoding); nothing is estimated. Units: 1 MB = 10^6 bytes, 1 GB = 10^9 bytes.\n")
    w("## Bucket inventory (before)\n")
    w(f"- Objects in the R2 bucket: **{inv['objects']:,}**, **{gb(inv['bytes']):.3f} GB** ({inv['bytes']:,} bytes).")
    refd = [g for g in inv["groups"] if g["referenced"]]
    unref = [g for g in inv["groups"] if not g["referenced"] and g["prefix"] == "listings"]
    w(f"- Referenced by the database (what the app serves): **{sum(g['objects'] for g in refd):,}** objects, **{gb(sum(g['bytes'] for g in refd)):.3f} GB**.")
    w(f"- Not referenced by any database row (orphans, left untouched): **{sum(g['objects'] for g in unref):,}** objects, **{gb(sum(g['bytes'] for g in unref)):.3f} GB**.")
    w("- By format: " + ", ".join(f"{g['ext'].upper()} {'referenced' if g['referenced'] else 'orphan'}: {g['objects']:,} ({gb(g['bytes']):.3f} GB)" for g in inv["groups"] if g["prefix"] == "listings") + ".")
    w(f"- Referenced objects missing from the bucket: {len(inv['referenced_missing_from_bucket'])}.\n")

    per_variant = ", ".join(v + ": " + str(sum(1 for r in ok if r["variant"] == v)) for v in VARIANTS)
    w("## Processing results\n")
    w(f"- Originals processed (downloaded and decoded): **{len(processed):,}** of {len(sources):,} referenced.")
    w(f"- Derivatives generated, uploaded and verified through the public URL: **{len(ok):,}** of {len(processed) * len(VARIANTS):,} ({per_variant}).")
    w(f"- Originals with both variants verified: **{len(fully_ok):,}**.")
    w(f"- Failed derivatives: **{len(failed)}**. Not processed: **{len(unprocessed)}**.\n")

    w("## Storage\n")
    w("| | Bytes | MB | GB |")
    w("|---|---:|---:|---:|")
    w(f"| Originals (processed set) | {O:,} | {mb(O):,.1f} | {gb(O):.3f} |")
    for v in VARIANTS:
        w(f"| Derivatives {v} ({VARIANTS[v]} px WebP) | {D[v]:,} | {mb(D[v]):,.1f} | {gb(D[v]):.3f} |")
    w(f"| All derivatives | {Dall:,} | {mb(Dall):,.1f} | {gb(Dall):.3f} |")
    w("")
    for v in VARIANTS:
        saved = O - D[v]
        w(f"- **{v} library vs originals:** {gb(D[v]):.3f} GB instead of {gb(O):.3f} GB. Saves {mb(saved):,.1f} MB ({gb(saved):.3f} GB), a **{100 * saved / O:.1f}% reduction**.")
    w(f"- **Both variants together vs originals:** {gb(Dall):.3f} GB vs {gb(O):.3f} GB, {100 * (O - Dall) / O:.1f}% smaller than the originals they were made from.")
    w(f"- **Bucket after this task:** originals are kept, so the bucket GROWS by {gb(Dall):.3f} GB, from {gb(inv['bytes']):.3f} GB to {gb(inv['bytes'] + Dall):.3f} GB. The saving is in what users download, not in what is stored.\n")

    # Served weight per context, as the DB update will set it.
    cover_cols = {"venues.cover_image_url"}
    w("## What users download for these photos (the app serves the derivative where one exists; database URLs unchanged)\n")
    ctx = [("Card / cover (w800)", "w800", lambda s: "venues.cover_image_url" in sources[s]["cols"] or "profiles.avatar_url" in sources[s]["cols"]),
           ("Detail / gallery (w1600)", "w1600", lambda s: bool(set(sources[s]["cols"]) - cover_cols - {"profiles.avatar_url"}))]
    w("| Context | Images | Originals | Served | Reduction |")
    w("|---|---:|---:|---:|---:|")
    for name, v, pred in ctx:
        ss = [s for s in processed if pred(s)]
        o = sum(orig_bytes[s] for s in ss)
        d = sum(served(s, v)[0] for s in ss)
        w(f"| {name} | {len(ss):,} | {mb(o):,.1f} MB | {mb(d):,.1f} MB | {100 * (o - d) / o if o else 0:.1f}% |")
    w("")

    def table(title, keyfn, labels=None):
        w(f"## {title}\n")
        w("| Group | Originals | Original MB | Avg original | w800 MB | w800 cut | w1600 MB | w1600 cut |")
        w("|---|---:|---:|---:|---:|---:|---:|---:|")
        groups = {}
        for s in processed:
            groups.setdefault(keyfn(s), []).append(s)
        for g, ss in sorted(groups.items(), key=lambda kv: -sum(orig_bytes[s] for s in kv[1])):
            o = sum(orig_bytes[s] for s in ss)
            d8 = sum(int(last[(s, 'w800')]['deriv_bytes']) for s in ss if last.get((s, 'w800')) in ok)
            d16 = sum(int(last[(s, 'w1600')]['deriv_bytes']) for s in ss if last.get((s, 'w1600')) in ok)
            w(f"| {g} | {len(ss):,} | {mb(o):,.1f} | {mb(o / len(ss)):.2f} MB | {mb(d8):,.1f} | {100 * (o - d8) / o:.1f}% | {mb(d16):,.1f} | {100 * (o - d16) / o:.1f}% |")
        w("")

    first = {s: next(r for r in recs if r["source_key"] == s and r.get("orig_bytes")) for s in processed}
    table("By image category", lambda s: first[s]["category"])
    table("By venue category (venue covers and galleries)", lambda s: first[s]["venue_category"] or "(none)")

    dims = {}
    for s in processed:
        r = first[s]
        W, H = int(r["orig_w"]), int(r["orig_h"])
        band = "≥ 3000 px wide" if W >= 3000 else "1600-2999 px" if W >= 1600 else "800-1599 px" if W >= 800 else "< 800 px"
        dims.setdefault(band, [0, 0])
        dims[band][0] += 1
        dims[band][1] += orig_bytes[s]
    w("## Original dimensions\n")
    w("| Width band | Originals | MB |")
    w("|---|---:|---:|")
    for b in ["≥ 3000 px wide", "1600-2999 px", "800-1599 px", "< 800 px"]:
        if b in dims:
            w(f"| {b} | {dims[b][0]:,} | {mb(dims[b][1]):,.1f} |")
    ups = {v: sum(1 for r in ok if r["variant"] == v and r["upscale_avoided"] == "1") for v in VARIANTS}
    w(f"\nNot upscaled (original already at or below the target width, re-encoded at its own size): w800 {ups['w800']:,}, w1600 {ups['w1600']:,}.\n")

    nw = [r for r in ok if r["worthwhile"] != "1"]
    w("## No worthwhile improvement\n")
    w(f"A derivative is only used when it is at most {int(WORTHWHILE * 100)}% of the original's bytes. Otherwise that context keeps serving the original. **{len(nw)}** derivatives fell short:\n")
    if nw:
        w("| Source | Category | Variant | Original | Derivative |")
        w("|---|---|---|---|---|")
        for r in sorted(nw, key=lambda r: r["source_key"]):
            w(f"| `{r['source_key']}` | {r['category']} | {r['variant']} | {r['orig_w']}×{r['orig_h']}, {int(r['orig_bytes']):,} B | {r['deriv_w']}×{r['deriv_h']}, {int(r['deriv_bytes']):,} B |")
        w("")
    w("## Failures and skips\n")
    if not failed and not unprocessed:
        w("None.\n")
    for r in failed:
        w(f"- `{r['source_key']}` {r['variant']}: {r['reason']}")
    for s in unprocessed:
        w(f"- `{s}`: not processed")
    w("")
    w("## Method\n")
    w("- Source set: every distinct R2 URL referenced by `venues.cover_image_url`, `venues.image_urls`, `events.cover_image_url`, `posts.photo_urls`, `profiles.avatar_url`, `merch_products.images` (and the other image columns, which hold no R2 URLs). See `db-references.json`.")
    w(f"- Encoding: Pillow, LANCZOS downscale to {VARIANTS['w800']} / {VARIANTS['w1600']} px wide (height from the original aspect ratio, never upscaled), WebP quality {QUALITY['w800']} / {QUALITY['w1600']}, method 6. EXIF orientation is applied to the pixels; the ICC colour profile is kept; other metadata (camera data, GPS) is not copied into derivatives.")
    w("- WebP only, no JPEG fallback: every Purday client (modern browsers, iOS 14+, Android) decodes WebP.")
    w("- Storage: `derivatives/w800/listings/<uuid>.webp` and `derivatives/w1600/listings/<uuid>.webp` beside the untouched `listings/<uuid>.<ext>` originals, with `Cache-Control: public, max-age=31536000, immutable`. Written only through the `image-derivatives` edge function, which can sign uploads under `derivatives/` and nothing else.")
    w("- Verification: each derivative was downloaded again through the public R2 URL and checked byte-for-byte (SHA-256), decoded, and its dimensions compared.")
    w("- Reproduce: `python scripts/images/imgopt.py report docs/image-optimisation/db-references.json docs/image-optimisation`.")
    open(os.path.join(out, "REPORT.md"), "w", encoding="utf-8", newline="\n").write("\n".join(L) + "\n")
    print("\n".join(L[:60]))


if __name__ == "__main__":
    cmd, refs, out = sys.argv[1], sys.argv[2], sys.argv[3]
    os.makedirs(out, exist_ok=True)
    if cmd == "report":
        report(refs, out)
        raise SystemExit(0)
    if cmd in ("inventory", "generate"):
        FN, ANON, TOKEN = env()
    if cmd == "inventory":
        inventory(refs, out)
    elif cmd == "generate":
        args = sys.argv[4:]
        w = int(args[args.index("--workers") + 1]) if "--workers" in args else 16
        lim = int(args[args.index("--limit") + 1]) if "--limit" in args else None
        generate(refs, out, w, lim)
    else:
        raise SystemExit("unknown command")
