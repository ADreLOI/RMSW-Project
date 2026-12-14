"""Export the final presentation (?deck=tutor-final) as a 16:9 PDF, one image per slide.

The dashboard must be running (default http://127.0.0.1:8768). Each slide is screenshotted by
headless Chrome through the ?print=tutor-final&sheet=N hook, then the ten PNGs are joined into
one PDF with Pillow. Screenshots avoid the print engine, whose layout differs from the screen.

    python code/webapp/scripts/export_final_deck_pdf.py [--base URL] [--chrome PATH] [--lang en|it]
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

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


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8768/")
    ap.add_argument("--chrome")
    ap.add_argument("--lang", default="en")
    ap.add_argument("--slides", type=int, default=10)
    ap.add_argument("--out", type=Path, help="default: static/final-talk/II2202-final-presentation-<lang>.pdf")
    a = ap.parse_args()
    chrome = find_chrome(a.chrome)
    with tempfile.TemporaryDirectory() as tmp:
        pages = []
        for n in range(1, a.slides + 1):
            png = Path(tmp) / f"slide{n:02d}.png"
            url = f"{a.base}?deck=tutor-final&lang={a.lang}&print=tutor-final&sheet={n}#presentation"
            for attempt in range(3):  # a headless start occasionally hangs; retry it
                try:
                    subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
                                    f"--user-data-dir={tmp}/profile", "--window-size=1152,648", "--force-device-scale-factor=2",
                                    "--virtual-time-budget=20000", "--run-all-compositor-stages-before-draw",
                                    f"--screenshot={png}", url], check=True, capture_output=True, timeout=90)
                    break
                except subprocess.TimeoutExpired:
                    if attempt == 2:
                        raise
            pages.append(Image.open(png).convert("RGB").crop((0, 0, 2304, 1296)))
        a.out = a.out or OUT_DIR / f"II2202-final-presentation-{a.lang}.pdf"
        a.out.parent.mkdir(parents=True, exist_ok=True)
        pages[0].save(a.out, save_all=True, append_images=pages[1:], resolution=192)
    print(f"{a.out} ({len(pages)} pages)")


if __name__ == "__main__":
    main()
