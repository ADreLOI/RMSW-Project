"""Export the final presentation and its linked appendix from a running dashboard.

Requires Chrome/Edge and Python packages Pillow and reportlab. Use --check to inspect
the page plan and link destinations without taking screenshots or writing a PDF.

    python code/webapp/scripts/export_final_deck_pdf.py [--base URL] [--chrome PATH] [--lang en|it]
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).resolve().parent
OUT_DIR = HERE.parent / "static" / "final-talk"
CHROMES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "google-chrome", "chromium", "chromium-browser",
]


def find_chrome(given: str | None) -> str:
    for c in ([given] if given else CHROMES):
        if c and (Path(c).exists() or shutil.which(c)):
            return c
    raise SystemExit("Chrome not found; pass --chrome")


def browse(chrome: str, tmp: Path, url: str, option: str) -> bytes:
    command = [chrome, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
               f"--user-data-dir={tmp / 'profile'}", "--window-size=1152,648",
               "--force-device-scale-factor=2", "--virtual-time-budget=20000",
               "--run-all-compositor-stages-before-draw", option, url]
    for attempt in range(3):
        try:
            return subprocess.run(command, check=True, capture_output=True, timeout=90).stdout
        except subprocess.TimeoutExpired:
            if attempt == 2:
                raise


def read_plan(dom: bytes) -> list[dict]:
    match = re.search(rb'<script[^>]*id="ft-pdf-index"[^>]*>(.*?)</script>', dom, re.S)
    if not match or b'data-deck-print="ready"' not in dom:
        raise SystemExit("PDF index unavailable. Check the browser and the dashboard URL/version.")
    pages = json.loads(match[1])
    main_end = next(i + 1 for i, p in enumerate(pages) if p["key"] == "questions")
    if main_end == len(pages):
        raise ValueError("Missing appendix")
    reachable = set(range(1, main_end + 1))
    for n, page in enumerate(pages, 1):
        if n > main_end and not any(link["target"] <= main_end for link in page["links"]):
            raise ValueError(f"No link back to the talk on page {n}")
        for link in page["links"]:
            x0, y0, x1, y1 = link["rect"]
            if not (1 <= link["target"] <= len(pages) and 0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1):
                raise ValueError(f"Invalid link on {page['key']}: {link}")
    pending = list(reachable)
    while pending:
        for link in pages[pending.pop() - 1]["links"]:
            if link["target"] not in reachable:
                reachable.add(link["target"])
                pending.append(link["target"])
    if len(reachable) != len(pages):
        raise ValueError("Unreachable pages in PDF appendix")
    return pages


def export(chrome: str, tmp: Path, url: str, pages: list[dict], out: Path) -> None:
    # Keep the original 12 x 6.75 inch sheet and the screen layout at 192 dpi.
    width, height = 864, 486
    pdf = Canvas(str(tmp / "deck.pdf"), pagesize=(width, height))
    pdf.setTitle("II2202 — USV·PAC")
    for n, page in enumerate(pages, 1):
        png = tmp / f"slide{n:02d}.png"
        browse(chrome, tmp, f"{url}&sheet={n}#presentation", f"--screenshot={png}")
        jpg = png.with_suffix(".jpg")
        with Image.open(png) as image:
            if image.width < 2304 or image.height < 1296:
                raise ValueError(f"Unexpected screenshot size on page {n}: {image.size}")
            image.crop((0, 0, 2304, 1296)).convert("RGB").save(jpg, quality=90, subsampling=0)
        pdf.bookmarkPage(f"slide-{n}")
        pdf.drawImage(str(jpg), 0, 0, width, height)
        for link in page["links"]:
            if link["target"] <= len(pages):  # --slides can truncate the appendix
                x0, y0, x1, y1 = link["rect"]
                pdf.linkRect("", f"slide-{link['target']}", (x0*width, y0*height, x1*width, y1*height),
                             relative=0, thickness=0)
        pdf.showPage()
    pdf.save()
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(tmp / "deck.pdf", out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8768/")
    ap.add_argument("--chrome")
    ap.add_argument("--lang", choices=["en", "it"], default="en")
    ap.add_argument("--slides", type=int, help="only export the first N pages (10 for the talk alone)")
    ap.add_argument("--check", action="store_true", help="validate the page index without writing a PDF")
    ap.add_argument("--out", type=Path, help="default: static/final-talk/II2202-final-presentation-<lang>.pdf")
    a = ap.parse_args()
    chrome = find_chrome(a.chrome)
    url = f"{a.base}?deck=tutor-final&lang={a.lang}&print=tutor-final&appendix=1"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as directory:
        tmp = Path(directory)
        pages = read_plan(browse(chrome, tmp, url + "#presentation", "--dump-dom"))
        if a.slides is not None and not 1 <= a.slides <= len(pages):
            ap.error(f"--slides must be between 1 and {len(pages)}")
        if a.check:
            print(f"{len(pages)} pages, {sum(len(p['links']) for p in pages)} links checked")
            return
        pages = pages[:a.slides]
        out = a.out or OUT_DIR / f"II2202-final-presentation-{a.lang}.pdf"
        export(chrome, tmp, url, pages, out)
        print(f"{out} ({len(pages)} pages)")


if __name__ == "__main__":
    main()
