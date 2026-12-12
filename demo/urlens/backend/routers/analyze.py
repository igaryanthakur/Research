"""/api/v1 routes for URLens: URL analysis with the frozen V3 stack."""
import datetime
import json
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Form, HTTPException, Request

from briefing import (
    CLASS_ADVICE,
    flatten_public_briefing,
    model_verdict,
    public_briefing,
    risk,
    shap_features,
    top_parts,
)
from engines.v3_url import InputError, segments
from exceptions import exception_host
from xai.public_narrator import build_facts, polish_public_briefing

router = APIRouter()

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


def _compose_response(r: dict, *, explained: bool, start: float) -> dict:
    cls = r["predicted_class"]
    score, band = risk(r["probabilities"])
    verdict = model_verdict(cls)
    template = public_briefing(r, score, band)
    pb = template
    narration_mode = "offline_template"

    if explained:
        polished = polish_public_briefing(build_facts(
            verdict=verdict,
            predicted_class=cls,
            confidence=r["probabilities"][cls],
            risk_score=score,
            risk_band=band,
            top_parts=top_parts(r.get("parts") or []),
            public_briefing=template,
        ))
        if polished:
            pb = polished
            narration_mode = "ai_wording"
        else:
            narration_mode = "ai_unavailable"

    out = {
        "scan_id": f"SCAN-{datetime.date.today().year}-{str(uuid.uuid4().int)[:5]}",
        "verdict": verdict,
        "confidence": r["probabilities"][cls],
        "risk_score": score,
        "risk_band": band,
        "shap_features": shap_features(r["parts"]),
        "explanation": flatten_public_briefing(pb),
        "action": pb["advice"],
        "narration_mode": narration_mode,
        "public_briefing": pb,
        "processing_time_ms": int((time.monotonic() - start) * 1000),
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "detection_mode": "v3_stack_exact_segment_shap" if explained else "v3_stack_predict_only",
        "v3": r,
    }
    if pb is not template:
        out["public_briefing_template"] = template
    return out


def _well_known_response(raw: str, cleaned: str, host: str, classes: list[str], start: float) -> dict:
    """Benign, risk 0 result for an exception-list domain; same shape as a model result."""
    pb = {
        "summary": "This link is classified as benign with 100.0% confidence (risk LOW, 0/100).",
        "noticed": [f"'{host}' is a well-known, established website."],
        "advice": CLASS_ADVICE["benign"],
        "disclaimer": (
            "This check scores the text of the link only. It does not open the page or inspect downloads."
        ),
    }
    return {
        "scan_id": f"SCAN-{datetime.date.today().year}-{str(uuid.uuid4().int)[:5]}",
        "verdict": "BENIGN",
        "confidence": 1.0,
        "risk_score": 0,
        "risk_band": "LOW",
        "shap_features": [],
        "explanation": flatten_public_briefing(pb),
        "action": pb["advice"],
        "narration_mode": "offline_template",
        "public_briefing": pb,
        "processing_time_ms": int((time.monotonic() - start) * 1000),
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "detection_mode": "well_known_domain",
        "v3": {
            "input": raw,
            "cleaned": cleaned,
            "predicted_class": "benign",
            "probabilities": {c: 1.0 if c == "benign" else 0.0 for c in classes},
            "n_segments": len(segments(cleaned)),
            "n_units": 0,
            "in_study_range": True,
            "parts": [],
            "v_full": 1.0,
            "v_empty": 1.0,
            "empty_string": "",
            "model_calls": 0,
            "explain_ms": 0.0,
            "explained": True,
        },
    }


@router.post("/analyze")
def analyze(
    request: Request,
    content: str = Form(""),
    explain: str = Form("true"),
) -> dict:
    """Full scan (explain=true): exact segment SHAP plus AI wording. Quick scan: prediction only."""
    do_explain = parse_bool(explain, "explain")
    start = time.monotonic()
    engine = request.app.state.url_engine
    host = exception_host(content)
    if host:
        try:
            raw, cleaned = engine._prepare(content)
        except InputError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return _well_known_response(raw, cleaned, host, engine.classes, start)
    try:
        r = engine.analyze(content) if do_explain else engine.analyze_fast(content)
    except InputError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return _compose_response(r, explained=do_explain, start=start)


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
        "source": "malicious_url_xai/results/v3/test_metrics.json",
    }
