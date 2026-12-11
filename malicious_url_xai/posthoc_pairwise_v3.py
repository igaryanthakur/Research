"""Post-hoc pairwise class comparisons for the V3 SHAP-vs-LIME agreement (RQ2).

Usage: python posthoc_pairwise_v3.py
Added 11 Dec 2026, after the main results were known; NOT part of documentation/v3_protocol.md.
The protocol's Kruskal-Wallis test says only that some predicted classes differ; this script says
which pairs differ and by how much. It reads results/v3/xai/main/per_url_agreement.csv only and
never re-runs a model or an explainer.

For each masking rule, on top-3 Jaccard minus per-URL chance:
- Kruskal-Wallis H with epsilon-squared effect size, H / (n - 1);
- six two-sided Mann-Whitney U tests between predicted classes, Holm-corrected;
- Cliff's delta per pair (P(a > b) - P(a < b)); |d| < 0.147 negligible, < 0.33 small,
  < 0.474 medium, otherwise large (Romano et al., 2006).
"""
import json
from datetime import date
from itertools import combinations
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

from src.data import CLASSES

ROOT = Path(__file__).resolve().parent
MAIN = ROOT / "results" / "v3" / "xai" / "main"
RULES = {"delete": "jaccard_minus_chance", "placeholder": "placeholder_jaccard_minus_chance"}


def cliffs_delta(a, b) -> float:
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    diff = a[:, None] - b[None, :]
    return float((np.sign(diff)).mean())


def magnitude(d: float) -> str:
    d = abs(d)
    return "negligible" if d < 0.147 else "small" if d < 0.33 else "medium" if d < 0.474 else "large"


def holm(pvalues: list[float]) -> list[float]:
    """Holm step-down adjusted p-values, in the input order."""
    m = len(pvalues)
    order = np.argsort(pvalues)
    adjusted = np.empty(m)
    running = 0.0
    for rank, idx in enumerate(order):
        running = max(running, (m - rank) * pvalues[idx])
        adjusted[idx] = min(1.0, running)
    return adjusted.tolist()


def rule_block(df: pd.DataFrame, col: str) -> dict:
    groups = {c: df.loc[df["pred"] == c, col].to_numpy() for c in CLASSES}
    kw = stats.kruskal(*groups.values())
    n = sum(len(g) for g in groups.values())
    pairs = list(combinations(CLASSES, 2))
    raw = [float(stats.mannwhitneyu(groups[a], groups[b], alternative="two-sided").pvalue)
           for a, b in pairs]
    adj = holm(raw)
    rows = []
    for (a, b), p, q in zip(pairs, raw, adj):
        d = cliffs_delta(groups[a], groups[b])
        rows.append({"pair": f"{a} vs {b}",
                     "median_a": round(float(np.median(groups[a])), 4),
                     "median_b": round(float(np.median(groups[b])), 4),
                     "p_raw": p, "p_holm": q, "significant_0.05": q < 0.05,
                     "cliffs_delta": round(d, 3), "magnitude": magnitude(d)})
    return {"kruskal_wallis": {"H": round(float(kw.statistic), 4), "p": float(kw.pvalue),
                               "epsilon_squared": round(float(kw.statistic) / (n - 1), 4)},
            "pairwise": rows}


def main():
    df = pd.read_csv(MAIN / "per_url_agreement.csv")
    out = {"analysis": "post-hoc, added 2026-12-11 after the main results were known; "
                       "not in the pre-registered protocol",
           "source": "per_url_agreement.csv",
           "measure": "top-3 Jaccard minus per-URL chance",
           "correction": "Holm over the 6 pairs, separately per masking rule",
           "rules": {rule: rule_block(df, col) for rule, col in RULES.items()},
           "generated_on": date.today().isoformat()}
    path = MAIN / "pairwise_class_tests.json"
    path.write_text(json.dumps(out, indent=2))
    for rule, block in out["rules"].items():
        kw = block["kruskal_wallis"]
        print(f"\n{rule}: H={kw['H']} p={kw['p']:.2e} eps2={kw['epsilon_squared']}")
        for r in block["pairwise"]:
            print(f"  {r['pair']:<26} p_holm={r['p_holm']:.2e} delta={r['cliffs_delta']:+.3f} {r['magnitude']}")
    print(f"\nSaved {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
