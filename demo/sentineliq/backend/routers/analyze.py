"""/api/v1/analyze for the research demo: only threat_type=url is live (frozen V3 stack)."""
import datetime
import json
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Form, HTTPException, Request

from briefing import briefing, model_verdict, risk, shap_features
from engines.v3_url import InputError

router = APIRouter()

LIVE_THREAT_TYPES = {"url"}
HACKATHON_THREAT_TYPES = {"phishing", "prompt_injection", "anomaly", "email"}
NOT_IN_DEMO = ("Not part of this research demo: only URL analysis with the V3 model is live. "
               "The '{t}' engine is kept in the code from the hackathon version but is not loaded.")
EXAMPLES_FILE = Path(__file__).resolve().parent.parent / "data" / "examples.json"

TRUTHY = {"1", "true", "yes", "on"}
FALSY = {"0", "false", "no", "off"}


def parse_explain(value: str) -> bool:
    """Form flag: default True. Accept common true/false strings."""
    raw = str(value).strip().lower()
    if raw in FALSY:
        return False
    if raw in TRUTHY or raw == "":
        return True
    raise HTTPException(status_code=400, detail="explain must be true or false.")


@router.post("/analyze")
def analyze(
    request: Request,
    threat_type: str = Form(...),
    content: str = Form(""),
    explain: str = Form("true"),
) -> dict:
    if threat_type in HACKATHON_THREAT_TYPES:
        raise HTTPException(status_code=501, detail=NOT_IN_DEMO.format(t=threat_type))
    if threat_type not in LIVE_THREAT_TYPES:
        raise HTTPException(status_code=400, detail=f"Unknown threat_type '{threat_type}'.")

    do_explain = parse_explain(explain)
    start = time.monotonic()
    try:
        if do_explain:
            r = request.app.state.url_engine.analyze(content)
        else:
            r = request.app.state.url_engine.analyze_fast(content)
    except InputError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    cls = r["predicted_class"]
    score, band = risk(r["probabilities"])
    model_says = model_verdict(cls)
    return {
        "incident_id": f"SCAN-{datetime.date.today().year}-{str(uuid.uuid4().int)[:5]}",
        "threat_type": "url",
        "verdict": "WELL_KNOWN" if r["allowlist_match"] else model_says,
        "model_verdict": model_says,
        "confidence": r["probabilities"][cls],
        "risk_score": score,
        "risk_band": band,
        "shap_features": shap_features(r["parts"]),
        **briefing(r),
        "processing_time_ms": int((time.monotonic() - start) * 1000),
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "detection_mode": (
            "v3_stack_exact_segment_shap" if do_explain else "v3_stack_predict_only"
        ),
        "v3": r,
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
