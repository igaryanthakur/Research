"""AI wording for the briefing: an LLM rewrites the template in plain English; never a new score.

Only the briefing facts (class, confidence, risk, the top URL parts and the template text) are
sent to the provider set in backend/.env; the full URL, page content and user data are not.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from narration_settings import narration_api_base, narration_api_key, narration_model

logger = logging.getLogger("urlens.narration")

SYSTEM = """You rewrite a URL-security briefing for everyday readers so they can trust the model's prediction.
You receive ONLY verified facts from a research URL classifier (V3).
Rules:
- Lead with the model's predicted class and confidence. Build trust using only the given link-text signals.
- Use only the provided facts. Do not invent new reasons, site behaviour, brand trust, malware names, or page content claims.
- Do not claim a site is well known, popular or trusted, and do not mention reputation lists; the model reads only the link text.
- Do not change the predicted class, confidence, risk numbers, or verdict.
- Do not say the threat is "confirmed" or that the user's device is infected.
- Keep summary to 1-2 short sentences; noticed as 1-3 short bullets; advice as 1-2 short sentences.
- End advice with: (AI wording — the score comes from our V3 model.)
- Reply with a single JSON object only, keys: summary (string), noticed (array of strings), advice (string), disclaimer (string).
"""


def _extract_json(text: str) -> dict[str, Any] | None:
    raw = (text or "").strip()
    if not raw:
        return None
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        pass
    match = re.search(r"\{[\s\S]*\}", raw)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


_FORBIDDEN = re.compile(
    r"\b(allow\s*-?list|well[-\s]?known\s+site|reputation\s+list)\b",
    re.IGNORECASE,
)


def _has_forbidden(text: str) -> bool:
    return bool(_FORBIDDEN.search(text or ""))


def _validate_polished(data: dict[str, Any], fallback: dict[str, Any]) -> dict[str, Any] | None:
    summary = data.get("summary")
    noticed = data.get("noticed")
    advice = data.get("advice")
    disclaimer = data.get("disclaimer") or fallback.get("disclaimer", "")
    if not isinstance(summary, str) or not summary.strip():
        return None
    if not isinstance(advice, str) or not advice.strip():
        return None
    if isinstance(noticed, str):
        noticed = [noticed]
    if not isinstance(noticed, list):
        return None
    clean_noticed = [str(x).strip() for x in noticed if str(x).strip()][:5]
    if not clean_noticed:
        clean_noticed = list(fallback.get("noticed") or [])
    out = {
        "summary": summary.strip(),
        "noticed": clean_noticed,
        "advice": advice.strip(),
        "disclaimer": str(disclaimer).strip() or fallback.get("disclaimer", ""),
    }
    blob = " ".join([out["summary"], *out["noticed"], out["advice"], out["disclaimer"]])
    if _has_forbidden(blob):
        logger.warning("AI wording rejected: it claimed site reputation the model cannot know.")
        return None
    if "(AI wording" not in out["advice"]:
        out["advice"] = out["advice"].rstrip() + " (AI wording — the score comes from our V3 model.)"
    return out


def build_facts(
    *,
    verdict: str,
    predicted_class: str,
    confidence: float,
    risk_score: int,
    risk_band: str,
    top_parts: list[dict],
    public_briefing: dict,
) -> dict[str, Any]:
    return {
        "verdict": verdict,
        "predicted_class": predicted_class,
        "confidence": confidence,
        "risk_score": risk_score,
        "risk_band": risk_band,
        "top_parts": top_parts,
        "public_briefing": public_briefing,
    }


def polish_public_briefing(facts: dict[str, Any], timeout_s: float = 12.0) -> dict[str, Any] | None:
    """Return the AI-worded briefing, or None when the key is missing or the provider fails."""
    key = narration_api_key()
    if not key:
        return None
    offline = facts.get("public_briefing") or {}
    if not isinstance(offline, dict):
        return None

    payload = {
        "model": narration_model(),
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {
                "role": "user",
                "content": (
                    "Rewrite this briefing for a non-technical user. Facts JSON:\n"
                    + json.dumps(facts, ensure_ascii=False)
                ),
            },
        ],
    }
    url = f"{narration_api_base()}/chat/completions"
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://127.0.0.1:8000",
        "X-Title": "URLens V3 research demo",
    }
    try:
        with httpx.Client(timeout=timeout_s) as client:
            res = client.post(url, headers=headers, json=payload)
            res.raise_for_status()
            body = res.json()
        content = body["choices"][0]["message"]["content"]
        parsed = _extract_json(content)
        if not parsed:
            logger.warning("AI wording returned non-JSON content.")
            return None
        return _validate_polished(parsed, offline)
    except Exception as exc:
        logger.warning("AI wording failed: %s", exc)
        return None
