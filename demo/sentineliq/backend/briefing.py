"""Product verdict, risk score and the plain-English briefing for one V3 result.

Every sentence is built from numbers in the result (class probabilities and segment effects).
Nothing here adds a reason the model did not produce.
"""
from __future__ import annotations

MALICIOUS_CLASSES = {"phishing", "malware", "defacement"}
VISIBLE_EFFECT = 0.005  # effects under 0.5 points are not named in the briefing
NAMED_PARTS = 3


def pct(p: float) -> str:
    return f"{100 * p:.1f}%"


def points(e: float) -> str:
    return f"{100 * e:+.1f} points"


def model_verdict(predicted_class: str) -> str:
    return "MALICIOUS" if predicted_class in MALICIOUS_CLASSES else "BENIGN"


def risk(probabilities: dict) -> tuple[int, str]:
    """Risk score = 100 x (1 - P(benign)), banded at 80 / 60 / 35."""
    score = int(round(100 * (1 - probabilities["benign"])))
    band = ("CRITICAL" if score >= 80 else "HIGH" if score >= 60
            else "MEDIUM" if score >= 35 else "LOW")
    return score, band


def _named(parts, sign: int) -> str:
    chosen = [p for p in parts if sign * p["effect"] >= VISIBLE_EFFECT]
    chosen = sorted(chosen, key=lambda p: -abs(p["effect"]))[:NAMED_PARTS]
    return ", ".join(f"'{p['text']}' ({points(p['effect'])})" for p in chosen)


def briefing(r: dict) -> dict:
    cls = r["predicted_class"]
    p = r["probabilities"][cls]
    explained = r.get("explained", True)
    lines = []
    if r["allowlist_match"]:
        lines.append(f"{r['allowlist_match']} is on this demo's disclosed allowlist of well-known "
                     f"sites, so the app labels it a well-known site. The model alone said: "
                     f"{cls} {pct(p)}. Being well known does not mean this exact page is harmless.")
    lines.append(f"The model predicts {cls} ({pct(p)}).")

    if not explained:
        lines.append("Segment explanation was skipped for a faster scan.")
    elif r["n_units"] == 0:
        lines.append("This address has no letter or digit parts, so there is nothing to explain.")
    else:
        lines.append(f"With every part of the address deleted ('{r['empty_string']}') the model "
                     f"scores {cls} at {pct(r['v_empty'])}; the parts together move it to "
                     f"{pct(r['v_full'])}.")
        up, down = _named(r["parts"], +1), _named(r["parts"], -1)
        if up:
            lines.append(f"Parts that raise the {cls} score most: {up}.")
        if down:
            lines.append(f"Parts that lower it most: {down}.")
        if not up and not down:
            lines.append("No single part moves the score by half a point or more.")
        if not r["in_study_range"]:
            lines.append(f"This address has {r['n_segments']} parts; addresses with fewer than 6 "
                         "were outside the explanation study, so read this explanation with care.")

    if r["allowlist_match"]:
        action = ("Well-known site by the app's allowlist. The model's own answer is shown below "
                  "for transparency.")
    elif model_verdict(cls) == "MALICIOUS":
        action = (f"Treat this address with caution: the model reads it as {cls}. Check it with "
                  "another source before opening it.")
    else:
        action = ("The model found no strong sign of a malicious address in its text. This does "
                  "not mean the page is harmless.")
    return {"explanation": " ".join(lines), "action": action, "narration_mode": "offline_template"}


def shap_features(parts) -> list[dict]:
    """Segment effects in the SentinelIQ shap_features shape (weight in percentage points)."""
    ordered = sorted(parts, key=lambda p: -abs(p["effect"]))
    return [{"feature": p["text"], "weight": abs(100 * p["effect"]),
             "direction": "positive" if p["effect"] >= 0 else "negative",
             "category": "url_segment"} for p in ordered]
