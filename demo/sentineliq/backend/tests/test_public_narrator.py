import json

import httpx

from xai import public_narrator as pn


def test_polish_without_key_returns_none(monkeypatch):
    monkeypatch.setattr(pn, "narration_api_key", lambda: "")
    assert pn.polish_public_briefing({"public_briefing": {"summary": "x"}}) is None


def test_polish_success(monkeypatch):
    monkeypatch.setattr(pn, "narration_api_key", lambda: "test-key")
    monkeypatch.setattr(pn, "narration_api_base", lambda: "https://example.test/v1")
    monkeypatch.setattr(pn, "narration_model", lambda: "openai/gpt-oss-120b")

    offline = {
        "summary": "Offline.",
        "noticed": ["a"],
        "advice": "Careful.",
        "disclaimer": "Demo.",
    }
    payload = {
        "choices": [
            {
                "message": {
                    "content": json.dumps(
                        {
                            "summary": "Clear summary.",
                            "noticed": ["Noticed one."],
                            "advice": "Stay safe.",
                            "disclaimer": "Demo.",
                        }
                    )
                }
            }
        ]
    }

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return payload

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, url, headers=None, json=None):
            assert "chat/completions" in url
            assert headers["Authorization"] == "Bearer test-key"
            assert json["model"] == "openai/gpt-oss-120b"
            return FakeResponse()

    monkeypatch.setattr(httpx, "Client", FakeClient)
    out = pn.polish_public_briefing({"public_briefing": offline})
    assert out["summary"] == "Clear summary."
    assert "AI wording" in out["advice"]


def test_polish_bad_json_returns_none(monkeypatch):
    monkeypatch.setattr(pn, "narration_api_key", lambda: "test-key")
    monkeypatch.setattr(pn, "narration_api_base", lambda: "https://example.test/v1")
    monkeypatch.setattr(pn, "narration_model", lambda: "openai/gpt-oss-120b")

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "not json at all"}}]}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, *a, **k):
            return FakeResponse()

    monkeypatch.setattr(httpx, "Client", FakeClient)
    assert pn.polish_public_briefing({"public_briefing": {"summary": "x", "noticed": [], "advice": "y", "disclaimer": "z"}}) is None
