# Arabic OCR for the discovery engine: RapidOCR (PaddleOCR PP-OCR models on ONNX Runtime, CPU,
# local and free). Run with the venv in data/ml/pyocr (see README).
# Usage: python ocr_ar.py <list.txt> <out.jsonl>
# Writes one JSON line per image: {path, lang, text, lines: [{text, x, y, h, score}], error}.
# Lines are in reading order for right-to-left text (top to bottom, then right to left).
import json
import sys


def main():
    from rapidocr import RapidOCR, LangRec, OCRVersion, ModelType
    # The Arabic recogniser exists as PP-OCRv5 mobile (the default v6 small model has no Arabic).
    engine = RapidOCR(params={"Rec.lang_type": LangRec.ARABIC, "Rec.ocr_version": OCRVersion.PPOCRV5, "Rec.model_type": ModelType.MOBILE})
    paths = [p.strip() for p in open(sys.argv[1], encoding="utf-8") if p.strip()]
    with open(sys.argv[2], "w", encoding="utf-8") as out:
        for p in paths:
            row = {"path": p, "lang": "ar", "text": "", "lines": [], "error": None}
            try:
                r = engine(p)
                if r is not None and r.txts:
                    lines = []
                    for box, txt, score in zip(r.boxes, r.txts, r.scores):
                        if score < 0.5 or not txt.strip():
                            continue
                        xs = [pt[0] for pt in box]; ys = [pt[1] for pt in box]
                        lines.append({"text": txt, "x": int(max(xs)), "y": int(min(ys)), "h": int(max(ys) - min(ys)), "score": round(float(score), 3)})
                    lines.sort(key=lambda l: (l["y"] // max(8, l["h"] // 2), -l["x"]))
                    row["lines"] = lines
                    row["text"] = "\n".join(l["text"] for l in lines)
            except Exception as e:  # one bad image never stops the batch
                row["error"] = str(e)[:200]
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()


if __name__ == "__main__":
    main()
