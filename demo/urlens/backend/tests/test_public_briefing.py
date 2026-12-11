from briefing import public_briefing, risk

PHISHY = "verify-account-information-step-checkingid.com"


def _base_result(**overrides):
    r = {
        "predicted_class": "phishing",
        "probabilities": {
            "benign": 0.1,
            "defacement": 0.05,
            "malware": 0.05,
            "phishing": 0.8,
        },
        "explained": True,
        "n_segments": 8,
        "in_study_range": True,
        "parts": [
            {"text": "secure", "effect": 0.12},
            {"text": "login", "effect": 0.08},
            {"text": "com", "effect": -0.02},
        ],
    }
    r.update(overrides)
    return r


def test_template_malicious_mentions_class_and_parts():
    r = _base_result()
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band)
    assert "phishing" in pb["summary"]
    assert any("secure" in line for line in pb["noticed"])
    assert "password" in pb["advice"].lower() or "caution" in pb["advice"].lower()
    assert "link" in pb["disclaimer"].lower()


def test_template_benign_is_prediction_first():
    r = _base_result(predicted_class="benign",
                     probabilities={"benign": 0.9, "defacement": 0.02, "malware": 0.02, "phishing": 0.06})
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band)
    assert "benign" in pb["summary"].lower() and "confidence" in pb["summary"].lower()


def test_template_quick_scan():
    r = _base_result(explained=False, parts=[])
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band)
    assert any("quick scan" in line.lower() for line in pb["noticed"])


def test_risk_bands():
    assert risk({"benign": 0.0}) == (100, "CRITICAL")
    assert risk({"benign": 0.4}) == (60, "HIGH")
    assert risk({"benign": 0.65}) == (35, "MEDIUM")
    assert risk({"benign": 0.66}) == (34, "LOW")


def _fake_polish(facts, timeout_s=12.0):
    return {
        "summary": "Friendly summary.",
        "noticed": ["Friendly notice."],
        "advice": "Be careful. (AI wording — the score comes from our V3 model.)",
        "disclaimer": facts["public_briefing"]["disclaimer"],
    }


def test_full_scan_always_shows_ai_wording(client, monkeypatch):
    seen = {}

    def spy(facts, timeout_s=12.0):
        seen.update(facts)
        return _fake_polish(facts)

    monkeypatch.setattr("routers.analyze.polish_public_briefing", spy)
    body = client.post("/api/v1/analyze", data={"content": PHISHY}).json()
    assert body["narration_mode"] == "ai_wording"
    assert body["public_briefing"]["summary"] == "Friendly summary."
    assert body["public_briefing_template"]["summary"]
    assert body["explanation"].startswith("Friendly summary.")
    # Only briefing facts reach the provider, never the full URL.
    assert PHISHY not in str(seen)
    assert set(seen) == {"verdict", "predicted_class", "confidence", "risk_score", "risk_band",
                         "top_parts", "public_briefing"}


def test_full_scan_falls_back_when_ai_unavailable(client, monkeypatch):
    monkeypatch.setattr("routers.analyze.polish_public_briefing", lambda facts, timeout_s=12.0: None)
    body = client.post("/api/v1/analyze", data={"content": PHISHY}).json()
    assert body["narration_mode"] == "ai_unavailable"
    assert "classifies this link as phishing" in body["public_briefing"]["summary"]
    assert "public_briefing_template" not in body


def test_quick_scan_never_calls_ai(client, monkeypatch):
    def boom(*_a, **_k):
        raise AssertionError("AI wording must not run on a quick scan")

    monkeypatch.setattr("routers.analyze.polish_public_briefing", boom)
    body = client.post("/api/v1/analyze", data={"content": PHISHY, "explain": "false"}).json()
    assert body["narration_mode"] == "offline_template"
