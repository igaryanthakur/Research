import pytest

FORBIDDEN = ("no https", "flagged because", "bert", "whois", "gemini")


def test_url_analysis(client):
    res = client.post("/api/v1/analyze", data={"threat_type": "url",
                                               "content": "verify-account-information-step-checkingid.com"})
    assert res.status_code == 200
    body = res.json()
    assert body["verdict"] == "MALICIOUS" and body["v3"]["predicted_class"] == "phishing"
    assert body["detection_mode"] == "v3_stack_exact_segment_shap"
    assert body["risk_score"] == round(100 * (1 - body["v3"]["probabilities"]["benign"]))
    assert len(body["shap_features"]) == body["v3"]["n_units"]
    text = (body["explanation"] + body["action"]).lower()
    assert not any(word in text for word in FORBIDDEN)


def test_allowlisted_url_keeps_model_prediction_for_users(client):
    body = client.post("/api/v1/analyze", data={"threat_type": "url",
                                                "content": "https://www.google.com",
                                                "polish": "false"}).json()
    # Product verdict follows the model; allowlist is research metadata only.
    assert body["verdict"] == body["model_verdict"] == "MALICIOUS"
    assert body["v3"]["allowlist_match"] == "google.com"
    assert body["v3"]["predicted_class"] == "phishing"
    pb = (body.get("public_briefing") or {})
    blob = " ".join([
        pb.get("summary", ""),
        pb.get("advice", ""),
        body.get("explanation", ""),
        body.get("action", ""),
    ]).lower()
    assert "allowlist" not in blob
    assert "well-known" not in blob
    assert "phishing" in pb.get("summary", "").lower()
    assert "classifies this link as phishing" in pb.get("summary", "").lower()


@pytest.mark.parametrize("threat_type", ["phishing", "prompt_injection", "anomaly", "email"])
def test_other_threat_types_are_stubbed(client, threat_type):
    res = client.post("/api/v1/analyze", data={"threat_type": threat_type, "content": "hello"})
    assert res.status_code == 501
    assert "Not part of this research demo" in res.json()["detail"]


def test_unknown_threat_type(client):
    res = client.post("/api/v1/analyze", data={"threat_type": "dns", "content": "x"})
    assert res.status_code == 400


def test_empty_url(client):
    res = client.post("/api/v1/analyze", data={"threat_type": "url", "content": " "})
    assert res.status_code == 400


def test_model_card_and_examples(client):
    card = client.get("/api/v1/model").json()
    assert card["test_accuracy"] == 0.9485 and card["test_macro_f1"] == 0.9338
    assert card["checksum_ok"] is True
    ex = client.get("/api/v1/examples").json()
    assert len(ex["held_out"]) == 10 and len(ex["everyday"]) == 3


def test_health(client):
    assert client.get("/api/v1/health").json()["model_checksum_ok"] is True
