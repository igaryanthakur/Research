"""Print candidate held-out test URLs for the demo's example buttons (seed 42).

Slots: 2 correct predictions per class with at least 6 segments, 1 phishing URL predicted
benign and 1 benign URL predicted phishing. URLs from the pilot and main XAI samples are left
out. A person picks one URL per slot by hand (the dataset has offensive URLs) and writes the
pick to data/examples.json; the pick is a presentation choice, not a research result.
"""
import pandas as pd

from engines.v3_url import ART, RESEARCH, segments

CANDIDATES = 5

preds = pd.read_csv(RESEARCH / "results" / "v3" / "test_predictions.csv",
                    usecols=["row_id", "true", "pred"])
urls = pd.read_parquet(ART / "clean.parquet", columns=["url_norm"])
preds["url"] = urls.loc[preds["row_id"], "url_norm"].to_numpy()
used = pd.concat([pd.read_csv(RESEARCH / "results" / "v3" / "xai" / f, usecols=["row_id"])
                  for f in ("pilot_sample.csv", "main_sample.csv")])["row_id"]
preds = preds[~preds["row_id"].isin(used)]
preds["n_segments"] = preds["url"].map(lambda u: len(segments(u)))

slots = [(f"{c} correct", (preds["true"] == c) & (preds["pred"] == c) & (preds["n_segments"] >= 6), 2)
         for c in ("benign", "defacement", "malware", "phishing")]
slots += [("phishing predicted benign", (preds["true"] == "phishing") & (preds["pred"] == "benign"), 1),
          ("benign predicted phishing", (preds["true"] == "benign") & (preds["pred"] == "phishing"), 1)]

for name, mask, picks in slots:
    pool = preds[mask].sample(CANDIDATES * picks, random_state=42)
    print(f"\n== {name} (pick {picks})")
    for row in pool.itertuples():
        print(f"  row {row.row_id:>6}  true={row.true:<10} pred={row.pred:<10} {row.url}")
