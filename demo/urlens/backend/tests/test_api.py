FORBIDDEN = ("no https", "flagged because", "bert", "whois", "gemini", "allowlist", "well-known")


def test_url_analysis(client):
    res = client.post("/api/v1/analyze", data={"content": "verify-account-information-step-checkingid.com"})
    assert res.status_code == 200
    body = res.json()
    assert body["verdict"] == "MALICIOUS" and body["v3"]["predicted_class"] == "phishing"
    assert body["detection_mode"] == "v3_stack_exact_segment_shap"
    assert body["risk_score"] == round(100 * (1 - body["v3"]["probabilities"]["benign"]))
    assert len(body["shap_features"]) == body["v3"]["n_units"]
    text = (body["explanation"] + body["action"]).lower()
    assert not any(word in text for word in FORBIDDEN)


def test_short_bare_domain_follows_model(client):
    body = client.post("/api/v1/analyze", data={"content": "https://www.google.com"}).json()
    assert body["verdict"] == "MALICIOUS"
    assert body["v3"]["predicted_class"] == "phishing"
    assert body["v3"]["in_study_range"] is False


def test_hackathon_endpoints_are_gone(client):
    assert client.post("/api/v1/narrate", json={}).status_code in (404, 405)


def test_empty_url(client):
    res = client.post("/api/v1/analyze", data={"content": " "})
    assert res.status_code == 400


def test_model_card_and_examples(client):
    card = client.get("/api/v1/model").json()
    assert card["test_accuracy"] == 0.9485 and card["test_macro_f1"] == 0.9338
    assert card["checksum_ok"] is True
    assert "allowlist" not in card
    ex = client.get("/api/v1/examples").json()
    assert len(ex["held_out"]) == 10 and len(ex["everyday"]) == 3


def test_health(client):
    h = client.get("/api/v1/health").json()
    assert h["model_checksum_ok"] is True
    assert "ai_wording_configured" in h
