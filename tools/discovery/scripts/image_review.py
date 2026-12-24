"""Image review helper for the discovery pipeline (any source: Commons, Wikidata, Instagram, sites).

  python -I scripts/image_review.py <queue.json> <outdir>

queue.json: a list of {id, venue, category, thumb_url, title, ...}. For every candidate it downloads
the thumbnail (cached), measures it, and writes:
  - metrics.json: per id, width/height of the thumb, sharpness (edge energy), brightness, contrast,
    colourfulness, a text/graphics hint (share of flat high-contrast pixels) and a visual score 0-100
  - sheet-NNN.jpg: labelled contact sheets (12 per sheet, grouped by venue) for a person to look at

The visual score only ranks; it never approves. Identity and rights are separate gates.
"""
import json, os, sys, time, urllib.request
from PIL import Image, ImageDraw, ImageFilter, ImageStat, ImageOps

UA = 'PurdayCatalogueBot/1.0 (destination catalogue; https://purday.app)'
CELL, COLS, PER = 360, 4, 12


def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return True
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=30) as r, open(path, 'wb') as f:
                f.write(r.read())
            time.sleep(0.4)
            return True
        except Exception:
            time.sleep(2 + attempt * 3)
    return False


def metrics(img):
    g = ImageOps.exif_transpose(img).convert('L')
    g.thumbnail((512, 512))
    edges = g.filter(ImageFilter.FIND_EDGES)
    sharp = ImageStat.Stat(edges).mean[0]            # edge energy: blur and haze score low
    st = ImageStat.Stat(g)
    bright, contrast = st.mean[0], st.stddev[0]
    rgb = img.convert('RGB'); rgb.thumbnail((256, 256))
    px = list(rgb.getdata())
    rg = [abs(r - gg) for r, gg, b in px]; yb = [abs((r + gg) / 2 - b) for r, gg, b in px]
    colour = (sum(rg) / len(rg) + sum(yb) / len(yb)) / 2
    # flat, saturated-extreme pixels are typical of posters, logos, screenshots and text overlays
    h = g.histogram(); flat = (sum(h[:8]) + sum(h[-8:])) / max(1, sum(h))
    score = 0
    score += min(30, sharp * 1.5)
    score += 20 - min(20, abs(bright - 125) / 4)
    score += min(20, contrast / 3)
    score += min(15, colour / 3)
    score += 15 - min(15, flat * 60)
    return dict(sharpness=round(sharp, 1), brightness=round(bright), contrast=round(contrast, 1),
                colourfulness=round(colour, 1), flat_share=round(flat, 3), visual_score=round(score))


def main(queue_path, out):
    q = json.load(open(queue_path, encoding='utf8'))
    os.makedirs(os.path.join(out, 'thumbs'), exist_ok=True)
    res, cells = {}, []
    for c in q:
        p = os.path.join(out, 'thumbs', f"{c['id']}.jpg")
        if not fetch(c['thumb_url'], p):
            res[c['id']] = {'error': 'download failed'}; continue
        try:
            im = Image.open(p); im.load()
        except Exception:
            res[c['id']] = {'error': 'not an image'}; continue
        m = metrics(im); m['thumb'] = list(im.size); res[c['id']] = m
        cells.append((c, im))
    json.dump(res, open(os.path.join(out, 'metrics.json'), 'w'), indent=1)
    for s in range(0, len(cells), PER):
        chunk = cells[s:s + PER]
        rows = (len(chunk) + COLS - 1) // COLS
        sheet = Image.new('RGB', (COLS * CELL, rows * (CELL + 44)), 'white')
        d = ImageDraw.Draw(sheet)
        for i, (c, im) in enumerate(chunk):
            t = ImageOps.exif_transpose(im).convert('RGB'); t.thumbnail((CELL - 8, CELL - 8))
            x, y = (i % COLS) * CELL, (i // COLS) * (CELL + 44)
            sheet.paste(t, (x + 4, y + 4))
            d.text((x + 4, y + CELL + 2), f"#{c['id']} {c['venue'][:34]}", fill='black')
            d.text((x + 4, y + CELL + 16), f"{str(c.get('title', ''))[:44]}", fill='#444')
            d.text((x + 4, y + CELL + 30), f"score {res[c['id']]['visual_score']}", fill='#06c')
        sheet.save(os.path.join(out, f'sheet-{s // PER + 1:03d}.jpg'), quality=82)
    print(f"{len(cells)} images, {sum(1 for v in res.values() if 'error' in v)} failed, {(len(cells) + PER - 1) // PER} sheets")


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
