# Text of a PDF (menus, brochures, catalogues) with PyMuPDF. Pages with almost no text layer are
# rendered to PNG so Windows OCR can read them. Usage: python pdftext.py <pdf> <png_dir> [max_pages]
# Prints one JSON object: {"pages": n, "text": [...per page...], "scanned": [png paths]}
import json, os, sys
import pymupdf

pdf, out_dir = sys.argv[1], sys.argv[2]
max_pages = int(sys.argv[3]) if len(sys.argv) > 3 else 20
os.makedirs(out_dir, exist_ok=True)
res = {"pages": 0, "text": [], "scanned": []}
try:
    doc = pymupdf.open(pdf)
    res["pages"] = doc.page_count
    base = os.path.splitext(os.path.basename(pdf))[0]
    for i, page in enumerate(doc):
        if i >= max_pages:
            break
        t = page.get_text("text") or ""
        res["text"].append(t[:20000])
        if len(t.strip()) < 40:
            png = os.path.join(out_dir, f"{base}-p{i + 1}.png")
            page.get_pixmap(dpi=150).save(png)
            res["scanned"].append(png)
except Exception as e:  # noqa: BLE001
    res["error"] = str(e)[:200]
# ASCII-escaped JSON: the Windows console code page cannot encode every character a PDF holds.
print(json.dumps(res, ensure_ascii=True))
