# Text of a PDF menu, page by page, for lib/menus.mjs lineItems(). Usage: python -P pdf_text.py file.pdf
import sys
import fitz  # PyMuPDF

doc = fitz.open(sys.argv[1])
for page in doc.pages(0, min(len(doc), 30)):
    sys.stdout.write(page.get_text("text") + "\n")
