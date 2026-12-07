"""Export the December opening figures from the two archived synthetic studies."""

import csv
import json
from pathlib import Path
from statistics import mean

from PIL import Image, ImageDraw, ImageFont


SIM = Path(__file__).resolve().parents[1]
OUTPUT = SIM.parent / "webapp/static/coastal-review"
INK, MUTED, TEAL, TRACK = "#18232e", "#475968", "#097b78", "#e7eef0"
LABELS = {
    "it": ("Griglia sintetica", "missioni finite con la coda corta", "Prova con recupero",
           "vantaggio medio della coda lunga", "Coda lunga", "Predittore di tendenza",
           "Divisione fissa", "Coda corta", "Persistenza", "Tendenza", "Tempo medio di missione"),
    "en": ("Synthetic grid", "missions finished with the short queue", "Recovery experiment",
           "average lead for the long queue", "Long queue", "Trend predictor",
           "Fixed partition", "Short queue", "Persistence", "Trend", "Mean mission time"),
}


def font(size, bold=False):
    for name in (("DejaVuSans-Bold.ttf", "arialbd.ttf") if bold else ("DejaVuSans.ttf", "arial.ttf")):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def panel(title, value, caption):
    image = Image.new("RGB", (960, 520), "#f6f9fa")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 960, 6), fill=TEAL)
    draw.text((40, 30), title, font=font(31, True), fill=INK)
    draw.text((38, 77), value, font=font(84, True), fill=TEAL, anchor="lt")
    draw.text((40, 178), caption, font=font(30), fill=INK)
    return image, draw


def bar(draw, y, label, value, limit, formatted, color):
    left, right = 349, 778
    draw.text((40, y), label, font=font(26), fill=INK, anchor="lm")
    draw.rectangle((left, y - 8, right, y + 8), fill=TRACK)
    if value:
        draw.rectangle((left, y - 8, left + (right-left)*value/limit, y + 8), fill=color)
    draw.text((919, y), formatted, font=font(28, True), fill=INK, anchor="rm")


def main():
    runs = json.loads((SIM / "results/core/runs.json").read_text())
    with (SIM / "results/extension/condition-summary.csv").open(newline="") as stream:
        conditions = list(csv.DictReader(stream))
    times = {key: mean(float(row["restricted_mean_s"]) for row in conditions if row["policy"] == key)
             for key in ("S3", "S4-T")}
    policies = ("S1", "S2", "S3", "S4-P", "S4-T")
    completed = {p: sum(r["complete"] for r in runs if r["policy"] == p) for p in policies}
    n = sum(r["policy"] == "S2" for r in runs)
    for lang, labels in LABELS.items():
        image, draw = panel(labels[0], f"{completed['S2']} / {n}", labels[1])
        names = (labels[6], labels[7], labels[4], labels[8], labels[9])
        for i, (policy, name) in enumerate(zip(policies, names)):
            bar(draw, 266 + 48*i, f"{policy}  {name}", completed[policy], n,
                str(completed[policy]), TEAL if policy == "S2" else MUTED)
        image.save(OUTPUT / f"opening-core-{lang}.png")
        image, draw = panel(labels[2], f"≈ {round(times['S4-T'] - times['S3'])} s", labels[3])
        draw.text((40, 260), labels[10], font=font(26, True), fill=MUTED)
        for i, (policy, name) in enumerate(zip(times, labels[4:6])):
            minutes, seconds = divmod(round(times[policy]), 60)
            bar(draw, 344 + 78*i, name, times[policy], 1500, f"{minutes}′ {seconds:02}″",
                TEAL if policy == "S3" else MUTED)
        image.save(OUTPUT / f"opening-recovery-{lang}.png")


if __name__ == "__main__":
    main()
