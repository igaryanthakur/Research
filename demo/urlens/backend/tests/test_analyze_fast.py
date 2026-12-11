"""Fast predict path and explain form flag."""


def test_analyze_fast_matches_full_probabilities(engine):
    url = "verify-account-information-step-checkingid.com"
    full = engine.analyze(url)
    fast = engine.analyze_fast(url)
    assert fast["predicted_class"] == full["predicted_class"]
    assert fast["explained"] is False
    assert full["explained"] is True
    assert fast["parts"] == []
    for cls in engine.classes:
        assert abs(fast["probabilities"][cls] - full["probabilities"][cls]) < 1e-12


def test_api_explain_false_uses_predict_only(client):
    res = client.post(
        "/api/v1/analyze",
        data={"content": "verify-account-information-step-checkingid.com", "explain": "false"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["detection_mode"] == "v3_stack_predict_only"
    assert body["v3"]["explained"] is False
    assert body["shap_features"] == []
    assert body["verdict"] == "MALICIOUS"
    assert "quick scan" in body["explanation"].lower()


def test_api_explain_default_still_full(client, monkeypatch):
    monkeypatch.setattr("routers.analyze.polish_public_briefing", lambda facts, timeout_s=12.0: None)
    res = client.post(
        "/api/v1/analyze",
        data={"content": "verify-account-information-step-checkingid.com"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["detection_mode"] == "v3_stack_exact_segment_shap"
    assert body["v3"]["explained"] is True
    assert len(body["shap_features"]) == body["v3"]["n_units"] > 0


def test_api_explain_invalid(client):
    res = client.post(
        "/api/v1/analyze",
        data={"content": "example.com", "explain": "maybe"},
    )
    assert res.status_code == 400
