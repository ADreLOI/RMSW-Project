"""Figure for the post-hoc memory/energy analysis (see resources.py); values come from its tables."""
import matplotlib.pyplot as plt

from .plotstyle import COLORS, COLUMN_IN, MUTED, paper, save

ONLINE = ("S3", "S4-T", "S4-P")


def memory_energy(summary):
    """Completed missions: reserved queue cells, airtime-only and always-listening communication energy."""
    rows = {r["policy"]: r for r in summary}
    specs = (
        ("queue_mean_cells_completed", "Reserved cells per boat\n(mean; peak 12 = 12 B)", "{:.1f}"),
        ("energy_airtime_j_completed", "Radio energy [J]\nairtime only (lower bound)", "{:.1f}"),
        ("energy_listening_j_completed", "Radio energy [J]\nreceiver always on", "{:.0f}"),
    )
    with paper():
        fig, axs = plt.subplots(1, 3, figsize=(COLUMN_IN, 2.3))
        for ax, (key, label, fmt) in zip(axs, specs):
            values = [rows[p][key] for p in ONLINE]
            bars = ax.bar(ONLINE, values, width=0.6, color=[COLORS[p] for p in ONLINE], edgecolor="white", linewidth=1)
            for bar, v in zip(bars, values):
                ax.annotate(fmt.format(v), (bar.get_x() + bar.get_width() / 2, v), xytext=(0, 2),
                            textcoords="offset points", ha="center", va="bottom", fontsize=7)
            if key == "queue_mean_cells_completed":
                ax.axhline(12, color=MUTED, linestyle="--", linewidth=0.8)
                ax.set_ylim(0, 13.5)
            else:
                ax.set_ylim(0, max(values) * 1.15)
            ax.set_title(label)
            ax.grid(axis="x", visible=False)
        fig.text(0.5, 0.0, "Completed missions only (S3 158, S4-T 156, S4-P 162 of 180). Energy is a projection from "
                 "the XBee-PRO 900HP datasheet, both boats.", ha="center", fontsize=7, color=MUTED)
        fig.tight_layout(rect=(0, 0.06, 1, 1))
    return fig


def write_all(tables, folder):
    save(memory_energy(tables["policy-summary"]), folder, "fig-memory-energy")
