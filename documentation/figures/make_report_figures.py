"""Redraw the report figures that needed correcting (Figures 5.1, 5.2, 6.1, 8.5, 8.7).

Reads saved result files only; no model is loaded and no experiment is re-run.
Run from the repository root:
    malicious_url_xai\\.venv\\Scripts\\python.exe documentation\\figures\\make_report_figures.py
"""
from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
V3 = ROOT / "malicious_url_xai" / "results" / "v3" / "xai" / "main"
V2 = ROOT / "malicious_url_xai" / "results" / "v2" / "xai"

BLUE_FACE, BLUE_EDGE = "#e8eef8", "#1f4e8c"
ORANGE_FACE, ORANGE_EDGE = "#fdf0dc", "#b36b00"
GREEN_FACE, GREEN_EDGE = "#e6f4ea", "#2e7d32"
GREY_FACE, GREY_EDGE = "#f2f2f2", "#666666"
SHAP_C, LIME_C = "#1f4e8c", "#d9822b"

plt.rcParams.update({"font.family": "DejaVu Serif", "font.size": 10})


def box(ax, x, y, w, h, text, face=BLUE_FACE, edge=BLUE_EDGE, size=10, weight="normal"):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.01,rounding_size=0.02",
                                linewidth=1.6, facecolor=face, edgecolor=edge))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=size,
            weight=weight, wrap=True)


def arrow(ax, a, b, text=None, style="-|>", color="#333333", offset=(0, 0.02), dashed=False):
    ax.add_patch(FancyArrowPatch(a, b, arrowstyle=style, mutation_scale=14, linewidth=1.4,
                                 color=color, linestyle="--" if dashed else "-"))
    if text:
        ax.text((a[0] + b[0]) / 2 + offset[0], (a[1] + b[1]) / 2 + offset[1], text,
                ha="center", va="bottom", fontsize=8.5, color="#333333")


def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    return fig, ax


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    print("wrote", OUT / name)


def fig_5_1():
    fig, ax = canvas(11, 5.2)
    w, h = 0.22, 0.27
    xs = [0.02, 0.27, 0.52, 0.77]
    top = [
        "Kaggle dataset\n651,191 URLs\n4 classes",
        "Cleaning\nremove scheme / www.\ndrop 4,047 conflicting URLs\nde-duplicate → 631,179",
        "Stratified split\n70 / 15 / 15\nseed 42",
        "Feature engineering\n48 lexical +\n300 char TF-IDF\n= 348 features",
    ]
    bottom = [
        "URLens demo\ndashboard + extension\nexact SHAP on URL parts",
        "Explanation experiment\nSHAP vs LIME on URL\nsegments (200 URLs),\ntwo masking rules",
        "Freeze V3\nSHA-256 manifest;\nwritten protocol\nand 20-URL pilot",
        "Model selection\non validation data\nV1 → V2 → V3",
    ]
    for x, t in zip(xs, top):
        box(ax, x, 0.62, w, h, t)
    for x, t in zip(xs, bottom):
        box(ax, x, 0.1, w, h, t, ORANGE_FACE, ORANGE_EDGE)
    for i in range(3):
        arrow(ax, (xs[i] + w, 0.755), (xs[i + 1], 0.755))
        arrow(ax, (xs[i + 1], 0.235), (xs[i] + w, 0.235))
    arrow(ax, (0.88, 0.62), (0.88, 0.37))
    ax.text(0.5, 0.97, "Stage 1: data and features", ha="center", fontsize=10, weight="bold")
    ax.text(0.5, 0.025, "Stage 2: model, experiment and demonstration", ha="center",
            fontsize=10, weight="bold")
    save(fig, "fig5_1_methodology.png")


def fig_5_2():
    fig = plt.figure(figsize=(11, 9.2))
    ax = fig.add_axes([0, 0.52, 1, 0.48])
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.text(0.5, 0.95, "(a) V3 stacked classifier", ha="center", fontsize=12, weight="bold")
    box(ax, 0.01, 0.38, 0.15, 0.26, "Cleaned URL\n(scheme and\nwww. removed)")
    box(ax, 0.21, 0.38, 0.18, 0.26, "348 features\n48 lexical +\n300 char 3/4-gram\nTF-IDF")
    box(ax, 0.45, 0.64, 0.17, 0.2, "XGBoost\n4 class\nprobabilities")
    box(ax, 0.45, 0.16, 0.17, 0.2, "LightGBM\n4 class\nprobabilities")
    box(ax, 0.68, 0.38, 0.15, 0.26, "Logistic\nRegression\non the 8\nprobabilities", ORANGE_FACE, ORANGE_EDGE)
    box(ax, 0.87, 0.38, 0.12, 0.26, "Predicted\nclass +\n4 probabilities", GREEN_FACE, GREEN_EDGE)
    arrow(ax, (0.16, 0.51), (0.21, 0.51))
    arrow(ax, (0.39, 0.55), (0.45, 0.72))
    arrow(ax, (0.39, 0.47), (0.45, 0.28))
    arrow(ax, (0.62, 0.74), (0.68, 0.57))
    arrow(ax, (0.62, 0.26), (0.68, 0.45))
    arrow(ax, (0.83, 0.51), (0.87, 0.51))
    ax.text(0.5, 0.03, "The Logistic Regression is trained on out-of-fold probabilities, so it never sees "
            "a base model's prediction on that model's own training rows.", ha="center", fontsize=9,
            style="italic")

    bx = fig.add_axes([0, 0, 1, 0.5])
    bx.set_xlim(0, 1)
    bx.set_ylim(0, 1)
    bx.axis("off")
    bx.text(0.5, 0.96, "(b) Explaining one prediction by hiding URL segments", ha="center",
            fontsize=12, weight="bold")
    url = "example.com/account/login?id=123"
    bx.text(0.02, 0.84, "1. Cut the URL into segments (runs of letters and digits):", fontsize=10)
    segs = ["example", "com", "account", "login", "id", "123"]
    x = 0.05
    for s in segs:
        wd = 0.02 + 0.014 * len(s)
        box(bx, x, 0.7, wd, 0.09, s, BLUE_FACE, BLUE_EDGE, size=10)
        x += wd + 0.015
    bx.text(x + 0.01, 0.745, f"from  {url}", fontsize=9.5, va="center", family="monospace")

    bx.text(0.02, 0.6, "2. Hide some segments (here: account and login) with one of two rules:",
            fontsize=10)
    box(bx, 0.05, 0.4, 0.38, 0.14, "delete rule (primary)\nexample.com//?id=123", GREY_FACE, GREY_EDGE, size=10)
    box(bx, 0.5, 0.4, 0.42, 0.14, "placeholder rule (secondary)\nexample.com/xxxxxxx/xxxxx?id=123",
        GREY_FACE, GREY_EDGE, size=10)

    bx.text(0.02, 0.3, "3. Rebuild the features and ask the full stack:", fontsize=10)
    box(bx, 0.05, 0.12, 0.2, 0.13, "masked URL text")
    box(bx, 0.32, 0.12, 0.2, 0.13, "recompute all\n348 features")
    box(bx, 0.59, 0.12, 0.17, 0.13, "full V3 stack", ORANGE_FACE, ORANGE_EDGE)
    box(bx, 0.82, 0.12, 0.16, 0.13, "P(predicted\nclass)", GREEN_FACE, GREEN_EDGE)
    arrow(bx, (0.25, 0.185), (0.32, 0.185))
    arrow(bx, (0.52, 0.185), (0.59, 0.185))
    arrow(bx, (0.76, 0.185), (0.82, 0.185))
    bx.text(0.5, 0.02, "SHAP repeats steps 2-3 for every one of the 2^6 = 64 hide/keep patterns (exact). "
            "LIME uses 1,000 random patterns and fits a weighted linear model.",
            ha="center", fontsize=9, style="italic")
    save(fig, "fig5_2_classifier_and_masking.png")


def fig_6_1():
    fig, ax = canvas(11.5, 6)
    box(ax, 0.01, 0.66, 0.22, 0.26, "Browser extension\n(Manifest V3)\npopup, auto-scan of the\nopen tab, links in\nGmail / Outlook")
    box(ax, 0.01, 0.2, 0.22, 0.26, "React dashboard\npaste a URL,\nknown failure cases")
    box(ax, 0.33, 0.36, 0.25, 0.34,
        "FastAPI backend (local)\nPOST /api/v1/analyze\nchecks freeze.json\nat start-up\n"
        "builds risk score\nand template briefing", ORANGE_FACE, ORANGE_EDGE)
    box(ax, 0.68, 0.72, 0.3, 0.2, "Frozen V3 stack\nclass + 4 probabilities")
    box(ax, 0.68, 0.42, 0.3, 0.2, "Exact SHAP on URL\nsegments (delete rule)")
    box(ax, 0.68, 0.06, 0.3, 0.26,
        "AI wording provider\n(OpenRouter)\nreceives briefing facts and\ntop URL parts only,\nnever the full URL",
        GREEN_FACE, GREEN_EDGE)
    arrow(ax, (0.23, 0.79), (0.33, 0.62))
    arrow(ax, (0.23, 0.33), (0.33, 0.44))
    ax.text(0.285, 0.73, "URL text\nonly", ha="left", fontsize=8.5)
    ax.text(0.255, 0.27, "URL text\nonly", ha="left", fontsize=8.5)
    arrow(ax, (0.58, 0.62), (0.68, 0.8))
    arrow(ax, (0.58, 0.54), (0.68, 0.52))
    arrow(ax, (0.58, 0.42), (0.68, 0.24))
    arrow(ax, (0.68, 0.12), (0.56, 0.36), dashed=True)
    ax.text(0.645, 0.36, "facts\n(full scan)", ha="left", fontsize=8.5)
    ax.text(0.5, 0.17, "AI-worded\ntext", ha="center", fontsize=8.5)
    ax.text(0.5, 0.0, "If the provider fails, the template briefing is shown and labelled "
            "\"AI wording unavailable\". The extension warns; it never blocks navigation.",
            ha="center", fontsize=9, style="italic")
    save(fig, "fig6_1_urlens_architecture.png")


def fig_8_5():
    df = pd.read_csv(V3 / "per_url.csv")
    df["shap_ms"] = df["shap_s"] * 1000
    df["lime_ms"] = df["lime_s"] * 1000
    units = sorted(df["n_units"].unique())
    counts = df.groupby("n_units").size()

    fig, (a, b) = plt.subplots(1, 2, figsize=(11, 4.3))
    a.plot(units, [2 ** u for u in units], "o-", color=SHAP_C, label="exact SHAP (2^n)")
    a.plot(units, [1000] * len(units), "s--", color=LIME_C, label="LIME (always 1,000)")
    for u in units:
        a.annotate(f"{counts[u]} URLs", (u, 2 ** u), textcoords="offset points", xytext=(0, 8),
                   ha="center", fontsize=8)
    a.set_ylim(0, 1180)
    a.set_xticks(units)
    a.set_xlabel("Segments in the URL (n)")
    a.set_ylabel("Model calls per explanation")
    a.set_title("Model calls")
    a.legend(loc="upper left", fontsize=9)
    a.grid(alpha=0.3)

    for col, c, lab, off in [("shap_ms", SHAP_C, "SHAP", -0.1), ("lime_ms", LIME_C, "LIME", 0.1)]:
        g = df.groupby("n_units")[col]
        med, q1, q3 = g.median(), g.quantile(0.25), g.quantile(0.75)
        xs = np.array(units) + off
        b.errorbar(xs, med[units], yerr=[med[units] - q1[units], q3[units] - med[units]],
                   fmt="o-", color=c, capsize=4, label=f"{lab} median (bar = middle 50%)")
    b.set_xticks(units)
    b.set_xlabel("Segments in the URL (n)")
    b.set_ylabel("Wall time per explanation (ms)")
    b.set_title("Time")
    b.legend(loc="center left", fontsize=9)
    b.grid(alpha=0.3)
    fig.tight_layout()
    save(fig, "fig8_5_cost.png")


def fig_8_7():
    import json

    df = pd.read_csv(V2 / "per_url_agreement.csv")
    nb = json.loads((V2 / "null_baseline.json").read_text())
    vals = df["jaccard_top5"].round(4).value_counts().sort_index()
    labels = {0.0: "0\n(0 of 5)", 0.1111: "0.11\n(1)", 0.25: "0.25\n(2)", 0.4286: "0.43\n(3)",
              0.6667: "0.67\n(4)", 1.0: "1.0\n(5)"}
    fig, ax = plt.subplots(figsize=(8, 4.3))
    xs = np.arange(len(vals))
    ax.bar(xs, vals.values, color="#7a9cc6", edgecolor=BLUE_EDGE)
    for x, v in zip(xs, vals.values):
        ax.text(x, v + 4, str(v), ha="center", fontsize=9)
    ax.set_ylim(0, vals.max() * 1.12)
    ax.set_xticks(xs)
    ax.set_xticklabels([labels.get(k, f"{k:.2f}") for k in vals.index])
    ax.set_xlabel("Top-5 Jaccard (shared features in brackets)")
    ax.set_ylabel("Number of URLs (of 500)")
    mean = df["jaccard_top5"].mean()
    uni = nb["uniform_chance_jaccard_exact"]
    same = nb["overall"]["jaccard_top5"]["null_mean_same_class"]
    ax.text(0.98, 0.95, f"observed mean = {mean:.3f}\nsame-class null = {same:.3f}\n"
            f"uniform chance = {uni:.3f}\nthreshold = 0.50",
            transform=ax.transAxes, ha="right", va="top", fontsize=9,
            bbox=dict(facecolor="white", edgecolor="#999999"))
    ax.set_title("V2 study: TreeSHAP vs LIME Tabular, top-5 of 36 features")
    ax.grid(axis="y", alpha=0.3)
    fig.tight_layout()
    save(fig, "fig8_7_v2_jaccard.png")


if __name__ == "__main__":
    fig_5_1()
    fig_5_2()
    fig_6_1()
    fig_8_5()
    fig_8_7()
