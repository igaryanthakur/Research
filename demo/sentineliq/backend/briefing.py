"""Product verdict, risk score and plain-English briefings for one V3 result.

End-user copy is prediction-first (class + confidence + SHAP parts). Allowlist is research
metadata only and is never written into public_briefing / explanation / action.
"""
from __future__ import annotations

MALICIOUS_CLASSES = {"phishing", "malware", "defacement"}
VISIBLE_EFFECT = 0.005  # effects under 0.5 points are not named in the briefing
NAMED_PARTS = 3

CLASS_ADVICE = {
    "phishing": (
        "Treat this link with caution. Do not enter passwords or personal details here. "
        "Open the real site from a bookmark or by typing the official address yourself."
    ),
    "malware": (
        "Treat this link with caution. Do not download or run files from it. "
        "Confirm the destination with another trusted source first."
    ),
    "defacement": (
        "Treat this link with caution. Confirm you are on the site you intended before trusting "
        "anything on the page."
    ),
    "benign": (
        "Based on the link text alone, this looks low-risk. Stay alert for unusual login prompts "
        "or downloads — the page itself is not inspected."
    ),
}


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


def top_parts(parts, k: int = NAMED_PARTS) -> list[dict]:
    ordered = sorted(parts or [], key=lambda p: -abs(p.get("effect", 0)))
    out = []
    for p in ordered[:k]:
        effect = float(p.get("effect", 0))
        if abs(effect) < VISIBLE_EFFECT and out:
            continue
        out.append({"text": str(p.get("text", "")), "effect": effect})
    return out


def public_briefing(r: dict, risk_score: int, risk_band: str, verdict: str) -> dict:
    """End-user copy grounded in the V3 prediction (+ SHAP parts). No allowlist messaging."""
    del verdict  # kept for call-site compatibility; prediction drives the copy
    cls = r["predicted_class"]
    p = r["probabilities"][cls]
    explained = r.get("explained", True)

    summary = (
        f"Our model classifies this link as {cls} with {pct(p)} confidence "
        f"(risk {risk_band}, {risk_score}/100)."
    )

    noticed: list[str] = []
    if not explained:
        noticed.append(
            "This was a quick scan of the link text. Open Analyse in the popup for a fuller breakdown."
        )
    elif not r.get("parts"):
        noticed.append("There were no clear letter/digit pieces in the link to highlight.")
    else:
        for part in top_parts(r["parts"]):
            if part["effect"] >= 0:
                noticed.append(
                    f"The piece '{part['text']}' most supported the {cls} prediction "
                    f"({points(part['effect'])})."
                )
            else:
                noticed.append(
                    f"The piece '{part['text']}' pulled against the {cls} prediction "
                    f"({points(part['effect'])})."
                )
        if not noticed:
            noticed.append(
                f"No single piece of the link strongly moved the {cls} score on its own."
            )

    advice = CLASS_ADVICE.get(cls, CLASS_ADVICE["benign"])
    disclaimer = (
        "This check scores the text of the link only. It does not open the page or inspect downloads."
    )

    return {
        "summary": summary,
        "noticed": noticed,
        "advice": advice,
        "disclaimer": disclaimer,
    }


def flatten_public_briefing(pb: dict) -> str:
    parts = [pb.get("summary", ""), *(pb.get("noticed") or []), pb.get("advice", "")]
    return " ".join(p for p in parts if p)


def briefing(r: dict) -> dict:
    """Product explanation/action — same prediction-first copy as public_briefing."""
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band, model_verdict(r["predicted_class"]))
    return {
        "explanation": flatten_public_briefing(pb),
        "action": pb["advice"],
        "narration_mode": "offline_template",
    }


def shap_features(parts) -> list[dict]:
    """Segment effects in the SentinelIQ shap_features shape (weight in percentage points)."""
    ordered = sorted(parts, key=lambda p: -abs(p["effect"]))
    return [{"feature": p["text"], "weight": abs(100 * p["effect"]),
             "direction": "positive" if p["effect"] >= 0 else "negative",
             "category": "url_segment"} for p in ordered]
