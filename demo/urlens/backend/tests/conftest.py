import pytest
from fastapi.testclient import TestClient

from main import app


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def engine(client):
    return client.app.state.url_engine


@pytest.fixture(autouse=True)
def no_network_ai_wording(monkeypatch):
    """Tests never call the AI provider; a test that needs AI wording patches its own fake."""
    monkeypatch.setattr("routers.analyze.polish_public_briefing", lambda facts, timeout_s=12.0: None)
