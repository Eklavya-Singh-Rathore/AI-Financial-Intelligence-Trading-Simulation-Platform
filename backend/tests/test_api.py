"""API tests that need no database (app boot, health, validation errors)."""

from __future__ import annotations

import pytest
from app.db.base import get_session
from app.main import app
from fastapi.testclient import TestClient


async def _null_session():
    """Stub session dependency: these tests must fail validation before any DB use."""
    yield None


@pytest.fixture
def client(monkeypatch):
    # Hermetic premise: NO auth configured (the local .env may set Supabase auth).
    from app.core.config import Settings, get_settings

    monkeypatch.setitem(Settings.model_config, "env_file", None)
    for key in (
        "DATABASE_URL", "API_KEY", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_JWT_SECRET"
    ):
        monkeypatch.setenv(key, "")
    get_settings.cache_clear()
    app.dependency_overrides[get_session] = _null_session
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_health_without_database(client, monkeypatch):
    from app.core.config import get_settings

    # Force the not-configured state regardless of the local .env.
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("EMBEDDINGS_MODE", "local")
    get_settings.cache_clear()
    try:
        r = client.get("/health")
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "ok"
        assert body["database"] == "not_configured"
        # local mode (test default) → no remote_inference block
        assert "remote_inference" not in body
    finally:
        monkeypatch.delenv("DATABASE_URL", raising=False)
        get_settings.cache_clear()


def test_health_remote_reports_cached_space_health(client, monkeypatch):
    from app.core.config import get_settings
    from app.services import space_client

    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("EMBEDDINGS_MODE", "remote")
    monkeypatch.setenv("INFERENCE_SPACE_URL", "https://example.test")
    get_settings.cache_clear()
    space_client.reset_space_client()
    # Simulate the keepalive job having cached a Space /health payload.
    space_client.get_space_client().last_health = {
        "embedding_model_id": "all-MiniLM-L6-v2",
        "device": "cpu",
        "app_version": "0.2.3",
    }
    try:
        body = client.get("/health").json()
        assert body["embeddings_mode"] == "remote"
        assert body["remote_inference"]["embedding_model_id"] == "all-MiniLM-L6-v2"
        assert body["remote_inference"]["device"] == "cpu"
    finally:
        for key in ("DATABASE_URL", "EMBEDDINGS_MODE", "INFERENCE_SPACE_URL"):
            monkeypatch.delenv(key, raising=False)
        get_settings.cache_clear()
        space_client.reset_space_client()


def test_openapi_lists_all_endpoints(client):
    paths = client.get("/openapi.json").json()["paths"]
    expected = {
        "/health",
        "/instruments",
        "/instruments/{symbol}/prices",
        "/instruments/{symbol}/indicators",
        "/ingest/run",
        "/agents/run",
        "/agents/runs",
        "/agents/runs/{run_id}",
        "/agents/runs/{run_id}/messages",
        "/chat/sessions",
        "/evaluation/summary",
    }
    assert expected <= set(paths)
    assert not any(
        path.startswith(("/backtest", "/simulation")) or path.endswith("/forecast")
        for path in paths
    )


def test_agents_run_body_validation(client):
    # debate_rounds out of range must 422 before any DB access
    r = client.post("/agents/run", json={"symbol": "RELIANCE", "debate_rounds": 9})
    assert r.status_code == 422
