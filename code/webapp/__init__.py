"""Browser assets shared by the relay and the local dashboard."""
from pathlib import Path

STATIC_DIR = Path(__file__).parent / "static"
REVIEW_ASSETS = {
    "coastal-review/review.json", "coastal-review/primary.json",
    "coastal-review/survey-rainsford.png", "coastal-review/survey-the-narrows.png",
} | {
    f"coastal-review/{figure}-{lang}.png"
    for figure in ("primary", "deadline", "duration", "power", "orders", "kernels",
                   "opening-core", "opening-recovery")
    for lang in ("en", "it")
} | {
    # Final presentation: deck code, text and the replay exported by export_final_talk.py.
    f"final-talk/{name}" for name in ("deck.js", "deck.css", "strings.js", "narrows.json", "narrows-map.png",
                                            "II2202-final-presentation-en.pdf", "II2202-final-presentation-it.pdf")
}
