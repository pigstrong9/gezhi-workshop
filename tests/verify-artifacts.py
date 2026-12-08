"""对浏览器真实生成的 PDF / DOCX / PNG 做结构与渲染验证。"""
import json
import re
import sys
import zipfile
from pathlib import Path

from PIL import Image
import pymupdf

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "artifacts"
report = {}

# ---- PDF ----
for name in ["note-bitmap.pdf", "note-vector-grid.pdf", "multi.pdf", "rowgap.pdf",
             "style-frame.pdf", "gap0.pdf", "gap2.pdf", "gap5.pdf"]:
    pdf = pymupdf.open(root / name)
    page = pdf[0]
    pix = page.get_pixmap(matrix=pymupdf.Matrix(1.4, 1.4), alpha=False)
    preview = root / ("preview-pdf-" + name.replace(".pdf", ".png"))
    pix.save(preview)
    report[name] = {
        "pages": pdf.page_count,
        "pageSize": [round(page.rect.width, 1), round(page.rect.height, 1)],
        "vectorDrawings": len(page.get_drawings()),
        "textChars": len(page.get_text().strip()),
        "images": len(page.get_images(full=True)),
        "preview": str(preview),
    }
    pdf.close()

# ---- DOCX ----
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
for name in ["font.docx", "note.docx", "merges.docx", "multi.docx", "rowgap.docx",
             "rowgap-merge.docx", "style-frame.docx", "gap0.docx", "gap2.docx", "gap5.docx"]:
    with zipfile.ZipFile(root / name) as z:
        names = z.namelist()
        doc = z.read("word/document.xml").decode("utf-8")
        report[name] = {
            "parts": names,
            "tables": doc.count("<w:tbl>"),
            "cells": doc.count("<w:tc>"),
            "gridSpan": len(re.findall(r'<w:gridSpan w:val="(\d+)"/>', doc)),
            "vMergeRestart": doc.count('<w:vMerge w:val="restart"/>'),
            "vMergeContinue": doc.count("<w:vMerge/>"),
            "pageBreaks": doc.count('<w:br w:type="page"/>'),
            "exactRows": doc.count('w:hRule="exact"'),
            "atLeastRows": doc.count('w:hRule="atLeast"'),
            "zeroCellMargins": '<w:tblCellMar><w:top w:w="0" w:type="dxa"/>' in doc,
            "hasFontTable": "word/fontTable.xml" in names,
            "pageBorders": "<w:pgBorders" in doc,
            "nilBorders": doc.count('<w:tcBorders><w:top w:val="nil"/>'),
        }

# ---- PNG ----
for name in ["font.png", "note.png", "merges.png", "unicode.png", "rowgap.png",
             "style-frame.png", "gap0.png", "gap2.png", "gap5.png"]:
    im = Image.open(root / name).convert("RGB")
    small = im.resize((620, int(im.height * 620 / im.width)))
    small.save(root / ("preview-" + name))
    px = list(small.getdata())
    dark = sum(1 for r, g, b in px if r < 180 and g < 180 and b < 180)
    report[name] = {"size": im.size, "mode": im.mode, "darkPixelsPreview": dark,
                    "preview": str(root / ("preview-" + name))}

(root / "verify-report.json").write_text(
    json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(json.dumps(report, ensure_ascii=False, indent=2))
