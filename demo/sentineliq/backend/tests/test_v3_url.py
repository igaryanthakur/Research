import json

import joblib
import numpy as np
import pandas as pd
import pytest

from engines.v3_url import (ART, RESEARCH, InputError, allowlist_match, check_model_files,
                            normalize_url)
from routers.analyze import EXAMPLES_FILE

EXAMPLES = json.loads(EXAMPLES_FILE.read_text(encoding="utf-8"))
EXAMPLE_URLS = [e["url"] for e in EXAMPLES["held_out"] + EXAMPLES["everyday"]]
XAI_MAIN = RESEARCH / "results" / "v3" / "xai"


def check_py_proba(url):
    """Probabilities exactly as malicious_url_xai/check.py computes them."""
    import check
    columns = json.loads((ART / "feature_names.json").read_text())
    bundle = joblib.load(ART / "final_model.joblib")
    return check._predict_proba(bundle, check._v3_frame(normalize_url(url), columns))


@pytest.mark.parametrize("url", EXAMPLE_URLS)
def test_probabilities_match_check_py(engine, url):
    r = engine.analyze(url)
    got = np.array([r["probabilities"][c] for c in engine.classes])
    assert np.abs(got - check_py_proba(url)).max() < 1e-6


@pytest.mark.parametrize("url", EXAMPLE_URLS)
def test_effects_add_up(engine, url):
    r = engine.analyze(url)
    assert abs(r["v_full"] - r["probabilities"][r["predicted_class"]]) < 1e-9
    total = sum(p["effect"] for p in r["parts"])
    assert abs(total - (r["v_full"] - r["v_empty"])) < 1e-6


def test_held_out_examples_reproduce_saved_predictions(engine):
    for e in EXAMPLES["held_out"]:
        assert engine.analyze(e["url"])["predicted_class"] == e["pred"], e["url"]


def test_matches_saved_main_run_shap(engine):
    sample = pd.read_csv(XAI_MAIN / "main_sample.csv")
    shap = pd.read_csv(XAI_MAIN / "main" / "shap_values.csv")
    shap = shap[shap["rule"] == "delete"]
    rows = sample[sample["url_norm"].map(lambda u: normalize_url(u) == u)]
    row = rows.sort_values("n_segments").iloc[0]
    saved = shap[shap["row_id"] == row["row_id"]].sort_values("unit")["value"].to_numpy()
    r = engine.analyze(row["url_norm"])
    assert r["predicted_class"] == row["pred"]
    got = np.array([p["effect"] for p in r["parts"]])
    assert len(got) == len(saved)
    assert np.abs(got - saved).max() < 1e-9


@pytest.mark.parametrize("url", ["google.com", "https://www.google.com", "mail.google.com/mail/u/0/",
                                 "GOOGLE.COM", "google.com:443/search"])
def test_allowlist_matches(engine, url):
    assert allowlist_match(normalize_url(url), engine.allowlist) == "google.com"


@pytest.mark.parametrize("url", ["paypal.com.secure-login.verify-account.xyz/update",
                                 "google.com@evil.example/login", "evil.example/google.com",
                                 "notgoogle.com"])
def test_allowlist_does_not_match(engine, url):
    assert allowlist_match(normalize_url(url), engine.allowlist) is None


def test_allowlist_keeps_model_answer(engine):
    r = engine.analyze("https://www.google.com")
    assert r["allowlist_match"] == "google.com"
    assert set(r["probabilities"]) == set(engine.classes) and r["parts"]


@pytest.mark.parametrize("bad", ["", "   ", "http://", "x" * 2001])
def test_rejects_unscorable_input(engine, bad):
    with pytest.raises(InputError):
        engine.analyze(bad)


def test_no_parts_means_nothing_to_explain(engine):
    r = engine.analyze("./?")
    assert r["n_units"] == 0 and r["parts"] == [] and r["v_full"] == r["v_empty"]


def test_long_url_is_capped_at_ten_parts(engine):
    r = engine.analyze("a.b.c.d.e.f.g.h.i.j.k.l/m/n")
    assert r["n_segments"] == 14 and r["n_units"] == 10 and r["model_calls"] == 1024


def test_model_files_match_freeze():
    assert check_model_files()


def test_v3_freeze_still_clean():
    from src.freeze import check_frozen
    check_frozen("v3")
