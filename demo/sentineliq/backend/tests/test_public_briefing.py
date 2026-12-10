from briefing import public_briefing, risk


def _base_result(**overrides):
    r = {
        "predicted_class": "phishing",
        "probabilities": {
            "benign": 0.1,
            "defacement": 0.05,
            "malware": 0.05,
            "phishing": 0.8,
        },
        "allowlist_match": None,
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


def test_public_briefing_malicious_mentions_class_and_parts():
    r = _base_result()
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band, "MALICIOUS")
    assert "phishing" in pb["summary"]
    assert any("secure" in line for line in pb["noticed"])
    assert "password" in pb["advice"].lower() or "caution" in pb["advice"].lower()
    assert "link" in pb["disclaimer"].lower()


def test_public_briefing_ignores_allowlist_for_users():
    r = _base_result(allowlist_match="google.com", predicted_class="benign",
                     probabilities={"benign": 0.9, "defacement": 0.02, "malware": 0.02, "phishing": 0.06})
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band, "BENIGN")
    blob = (pb["summary"] + " " + pb["advice"] + " " + " ".join(pb["noticed"])).lower()
    assert "allowlist" not in blob
    assert "well-known" not in blob
    assert "benign" in pb["summary"].lower()
    assert "classifies" in pb["summary"].lower() or "confidence" in pb["summary"].lower()


def test_public_briefing_fast_scan():
    r = _base_result(explained=False, parts=[])
    score, band = risk(r["probabilities"])
    pb = public_briefing(r, score, band, "MALICIOUS")
    assert any("quick scan" in line.lower() for line in pb["noticed"])


def test_analyze_includes_public_briefing(client):
    body = client.post(
        "/api/v1/analyze",
        data={
            "threat_type": "url",
            "content": "verify-account-information-step-checkingid.com",
            "explain": "true",
            "polish": "false",
        },
    ).json()
    assert "public_briefing" in body
    assert body["public_briefing"]["summary"]
    assert body["narration_mode"] in {"offline_template", "llm_unavailable"}
    assert body["verdict"] == "MALICIOUS"


def test_analyze_polish_false_never_needs_key(client, monkeypatch):
    called = {"n": 0}

    def boom(*_a, **_k):
        called["n"] += 1
        raise AssertionError("narrator should not run")

    monkeypatch.setattr("routers.analyze.polish_public_briefing", boom)
    monkeypatch.setattr("routers.analyze.narration_available", lambda: True)
    res = client.post(
        "/api/v1/analyze",
        data={
            "threat_type": "url",
            "content": "verify-account-information-step-checkingid.com",
            "explain": "true",
            "polish": "false",
        },
    )
    assert res.status_code == 200
    assert called["n"] == 0
    assert res.json()["narration_mode"] == "offline_template"


def test_analyze_polish_success(client, monkeypatch):
    monkeypatch.setattr("routers.analyze.narration_available", lambda: True)

    def fake_polish(facts, timeout_s=12.0):
        offline = facts["public_briefing"]
        return {
            "summary": "Friendly summary.",
            "noticed": ["Friendly notice."],
            "advice": "Be careful. (AI wording — the score comes from our V3 model.)",
            "disclaimer": offline["disclaimer"],
        }

    monkeypatch.setattr("routers.analyze.polish_public_briefing", fake_polish)
    body = client.post(
        "/api/v1/analyze",
        data={
            "threat_type": "url",
            "content": "verify-account-information-step-checkingid.com",
            "explain": "true",
            "polish": "true",
        },
    ).json()
    assert body["narration_mode"] == "llm_polish"
    assert body["public_briefing"]["summary"] == "Friendly summary."
    assert body["public_briefing_offline"]["summary"]


def test_narrate_endpoint(client, monkeypatch):
    monkeypatch.setattr("routers.analyze.narration_available", lambda: True)

    def fake_polish(facts, timeout_s=12.0):
        return {
            "summary": "Polished.",
            "noticed": ["One."],
            "advice": "Do this. (AI wording — the score comes from our V3 model.)",
            "disclaimer": facts["public_briefing"]["disclaimer"],
        }

    monkeypatch.setattr("routers.analyze.polish_public_briefing", fake_polish)
    res = client.post(
        "/api/v1/narrate",
        json={
            "verdict": "MALICIOUS",
            "predicted_class": "phishing",
            "confidence": 0.9,
            "risk_score": 90,
            "risk_band": "CRITICAL",
            "public_briefing": {
                "summary": "Offline summary.",
                "noticed": ["Part x"],
                "advice": "Be careful.",
                "disclaimer": "Demo.",
            },
        },
    )
    assert res.status_code == 200
    assert res.json()["narration_mode"] == "llm_polish"


def test_narrate_without_key(client, monkeypatch):
    monkeypatch.setattr("routers.analyze.narration_available", lambda: False)
    res = client.post(
        "/api/v1/narrate",
        json={"public_briefing": {"summary": "x", "noticed": [], "advice": "y", "disclaimer": "z"}},
    )
    assert res.status_code == 503


def test_health_includes_narration_flag(client):
    h = client.get("/api/v1/health").json()
    assert "narration_available" in h
