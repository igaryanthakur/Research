"""URL engine for the demo: the frozen V3 stack and exact segment SHAP (delete rule).

Scoring and explanation call the research code in malicious_url_xai/src unchanged; this module
only cleans the input, applies the disclosed allowlist and shapes the result for the API.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import threading
import time
from pathlib import Path

import joblib
import numpy as np

RESEARCH = Path(os.getenv("V3_RESEARCH_DIR",
                          Path(__file__).resolve().parents[4] / "malicious_url_xai"))
if str(RESEARCH) not in sys.path:
    sys.path.insert(0, str(RESEARCH))

from src.explain_v3 import (MIN_SEGMENTS, StackModel, coalition_values,  # noqa: E402
                            exact_shapley, segments, unit_text, units)
from src.features import hostname, normalize_url  # noqa: E402

ART = RESEARCH / "artifacts" / "v3"
FREEZE = RESEARCH / "results" / "v3" / "freeze.json"
TEST_METRICS = RESEARCH / "results" / "v3" / "test_metrics.json"
ALLOWLIST_FILE = Path(__file__).resolve().parent.parent / "data" / "allowlist.txt"
CHECKED_FILES = ["final_model.joblib", "ngram_vectorizer.joblib", "feature_names.json",
                 "label_encoder.joblib"]

MAX_INPUT_LENGTH = 2000
TOP_K = 3


class InputError(ValueError):
    """The input cannot be scored (empty, too long, or nothing left after cleaning)."""


def load_allowlist(path: Path = ALLOWLIST_FILE) -> list[str]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [ln.strip().lower() for ln in lines if ln.strip() and not ln.lstrip().startswith("#")]


def allowlist_match(cleaned: str, allowlist) -> str | None:
    """Listed domain when the real hostname equals it or is a subdomain of it, else None."""
    host = hostname(cleaned).lower().rstrip(".")
    for domain in allowlist:
        if host == domain or host.endswith("." + domain):
            return domain
    return None


def check_model_files(art: Path = ART, freeze: Path = FREEZE) -> bool:
    """True when the model files the demo loads match results/v3/freeze.json byte for byte."""
    manifest = json.loads(freeze.read_text())["sha256"]
    for name in CHECKED_FILES:
        digest = hashlib.sha256((art / name).read_bytes()).hexdigest()
        if manifest.get(f"artifacts/v3/{name}") != digest:
            return False
    return True


class V3UrlEngine:
    def __init__(self, art: Path = ART):
        self.model = StackModel(art)
        self.classes = [str(c) for c in joblib.load(art / "label_encoder.joblib").classes_]
        self.allowlist = load_allowlist()
        self.checksum_ok = check_model_files(art)
        self.metrics = json.loads(TEST_METRICS.read_text())
        self._lock = threading.Lock()

    def proba(self, cleaned: str) -> np.ndarray:
        return self.model.predict_proba([cleaned])[0]

    def _prepare(self, raw: str) -> tuple[str, str]:
        raw = str(raw).strip()
        if not raw:
            raise InputError("Enter a URL.")
        if len(raw) > MAX_INPUT_LENGTH:
            raise InputError(f"URL is longer than {MAX_INPUT_LENGTH} characters.")
        cleaned = normalize_url(raw)
        if not cleaned:
            raise InputError("Nothing is left of this URL after removing the scheme and www.")
        return raw, cleaned

    def analyze_fast(self, raw: str) -> dict:
        """Predict only (no segment SHAP). Same class probabilities as analyze()."""
        raw, cleaned = self._prepare(raw)
        with self._lock:
            start = time.perf_counter()
            proba = self.proba(cleaned)
            elapsed_ms = (time.perf_counter() - start) * 1000
        cls = int(np.argmax(proba))
        predicted = self.classes[cls]
        n_seg = len(segments(cleaned))
        return {
            "input": raw,
            "cleaned": cleaned,
            "predicted_class": predicted,
            "probabilities": {c: float(p) for c, p in zip(self.classes, proba)},
            "allowlist_match": allowlist_match(cleaned, self.allowlist),
            "n_segments": n_seg,
            "n_units": 0,
            "in_study_range": n_seg >= MIN_SEGMENTS,
            "parts": [],
            "v_full": float(proba[cls]),
            "v_empty": float(proba[cls]),
            "empty_string": "",
            "model_calls": 1,
            "explain_ms": float(elapsed_ms),
            "explained": False,
        }

    def analyze(self, raw: str) -> dict:
        raw, cleaned = self._prepare(raw)

        with self._lock:
            start = time.perf_counter()
            proba = self.proba(cleaned)
            cls = int(np.argmax(proba))
            u = units(cleaned)
            n = len(u)
            calls_before = self.model.calls
            values, strings = coalition_values(
                lambda s: self.model.predict_proba(s)[:, cls], cleaned, u, rule="delete")
            phi = exact_shapley(values, n) if n else np.zeros(0)
            calls = self.model.calls - calls_before
            explain_ms = (time.perf_counter() - start) * 1000

        ranked = sorted(range(n), key=lambda i: (-abs(phi[i]), i))
        top = sorted(ranked[:TOP_K]) if n >= TOP_K else []
        parts = [{
            "index": i,
            "text": unit_text(cleaned, unit),
            "start": unit[0][0],
            "end": unit[-1][1],
            "n_segments": len(unit),
            "effect": float(phi[i]),
            "top": i in top,
        } for i, unit in enumerate(u)]

        predicted = self.classes[cls]
        return {
            "input": raw,
            "cleaned": cleaned,
            "predicted_class": predicted,
            "probabilities": {c: float(p) for c, p in zip(self.classes, proba)},
            "allowlist_match": allowlist_match(cleaned, self.allowlist),
            "n_segments": len(segments(cleaned)),
            "n_units": n,
            "in_study_range": len(segments(cleaned)) >= MIN_SEGMENTS,
            "parts": parts,
            "v_full": float(values[-1]),
            "v_empty": float(values[0]),
            "empty_string": strings[0],
            "model_calls": int(calls),
            "explain_ms": float(explain_ms),
            "explained": True,
        }
