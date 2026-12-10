"""/api/v1/analyze for the research demo: only threat_type=url is live (frozen V3 stack)."""
import datetime
import json
import time
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Form, HTTPException, Request
from pydantic import BaseModel, Field

from briefing import (
    briefing,
    flatten_public_briefing,
    model_verdict,
    public_briefing,
    risk,
    shap_features,
    top_parts,
)
from engines.v3_url import InputError
from narration_settings import narration_available
from xai.public_narrator import build_facts, polish_public_briefing

router = APIRouter()

LIVE_THREAT_TYPES = {"url"}
HACKATHON_THREAT_TYPES = {"phishing", "prompt_injection", "anomaly", "email"}
NOT_IN_DEMO = ("Not part of this research demo: only URL analysis with the V3 model is live. "
               "The '{t}' engine is kept in the code from the hackathon version but is not loaded.")
EXAMPLES_FILE = Path(__file__).resolve().parent.parent / "data" / "examples.json"

TRUTHY = {"1", "true", "yes", "on"}
FALSY = {"0", "false", "no", "off"}


def parse_bool(value: str, field: str) -> bool:
    raw = str(value).strip().lower()
    if raw in FALSY:
        return False
    if raw in TRUTHY or raw == "":
        return True
    raise HTTPException(status_code=400, detail=f"{field} must be true or false.")


def _compose_response(r: dict, *, do_explain: bool, do_polish: bool, start: float) -> dict:
    cls = r["predicted_class"]
    score, band = risk(r["probabilities"])
    model_says = model_verdict(cls)
    # Product verdict follows the model prediction. Allowlist remains on v3 for research only.
    verdict = model_says
    brief = briefing(r)
    offline_pb = public_briefing(r, score, band, verdict)
    narration_mode = brief["narration_mode"]
    pb = offline_pb
    pb_offline = None

    want_polish = do_polish and do_explain and narration_available()
    if want_polish:
        facts = build_facts(
            verdict=verdict,
            predicted_class=cls,
            confidence=r["probabilities"][cls],
            risk_score=score,
            risk_band=band,
            top_parts=top_parts(r.get("parts") or []),
            public_briefing=offline_pb,
        )
        polished = polish_public_briefing(facts)
        if polished:
            pb_offline = offline_pb
            pb = polished
            narration_mode = "llm_polish"
            brief = {
                **brief,
                "explanation": flatten_public_briefing(polished),
                "action": polished["advice"],
                "narration_mode": narration_mode,
            }
        else:
            narration_mode = "llm_unavailable"

    out = {
        "incident_id": f"SCAN-{datetime.date.today().year}-{str(uuid.uuid4().int)[:5]}",
        "threat_type": "url",
        "verdict": verdict,
        "model_verdict": model_says,
        "confidence": r["probabilities"][cls],
        "risk_score": score,
        "risk_band": band,
        "shap_features": shap_features(r["parts"]),
        **brief,
        "narration_mode": narration_mode,
        "public_briefing": pb,
        "processing_time_ms": int((time.monotonic() - start) * 1000),
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "detection_mode": (
            "v3_stack_exact_segment_shap" if do_explain else "v3_stack_predict_only"
        ),
        "v3": r,
    }
    if pb_offline is not None:
        out["public_briefing_offline"] = pb_offline
    return out


@router.post("/analyze")
def analyze(
    request: Request,
    threat_type: str = Form(...),
    content: str = Form(""),
    explain: str = Form("true"),
    polish: str = Form("true"),
) -> dict:
    if threat_type in HACKATHON_THREAT_TYPES:
        raise HTTPException(status_code=501, detail=NOT_IN_DEMO.format(t=threat_type))
    if threat_type not in LIVE_THREAT_TYPES:
        raise HTTPException(status_code=400, detail=f"Unknown threat_type '{threat_type}'.")

    do_explain = parse_bool(explain, "explain")
    do_polish = parse_bool(polish, "polish")
    start = time.monotonic()
    try:
        if do_explain:
            r = request.app.state.url_engine.analyze(content)
        else:
            r = request.app.state.url_engine.analyze_fast(content)
    except InputError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return _compose_response(r, do_explain=do_explain, do_polish=do_polish, start=start)


class NarrateBody(BaseModel):
    verdict: str = ""
    predicted_class: str = ""
    confidence: float = 0.0
    risk_score: int = 0
    risk_band: str = ""
    allowlist_match: str | None = None
    top_parts: list[dict[str, Any]] = Field(default_factory=list)
    public_briefing: dict[str, Any] = Field(default_factory=dict)


@router.post("/narrate")
def narrate(body: NarrateBody) -> dict:
    if not narration_available():
        raise HTTPException(
            status_code=503,
            detail="Narration is not configured. Set NARRATION_API_KEY in backend/.env.",
        )
    offline = body.public_briefing or {}
    if not offline.get("summary"):
        raise HTTPException(status_code=400, detail="public_briefing.summary is required.")

    facts = build_facts(
        verdict=body.verdict,
        predicted_class=body.predicted_class,
        confidence=body.confidence,
        risk_score=body.risk_score,
        risk_band=body.risk_band,
        top_parts=body.top_parts or [],
        public_briefing=offline,
    )
    polished = polish_public_briefing(facts)
    if not polished:
        raise HTTPException(status_code=502, detail="Narration provider failed or returned invalid JSON.")
    return {
        "public_briefing": polished,
        "public_briefing_offline": offline,
        "narration_mode": "llm_polish",
    }


@router.get("/examples")
def examples() -> dict:
    return json.loads(EXAMPLES_FILE.read_text(encoding="utf-8"))


@router.get("/model")
def model_card(request: Request) -> dict:
    engine = request.app.state.url_engine
    m = engine.metrics
    return {
        "name": "V3 stack: XGBoost + LightGBM into Logistic Regression, 348 inputs",
        "classes": engine.classes,
        "test_accuracy": m["accuracy"],
        "test_macro_f1": m["macro_f1"],
        "f1_by_class": {c: m[f"f1_{c}"] for c in engine.classes},
        "checksum_ok": engine.checksum_ok,
        "allowlist": engine.allowlist,
        "source": "malicious_url_xai/results/v3/test_metrics.json",
    }
