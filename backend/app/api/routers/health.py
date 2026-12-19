"""Health/liveness endpoints."""

from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import text

from app.core.config import get_settings
from app.db.base import get_engine

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    """Liveness + database connectivity check."""
    settings = get_settings()
    db_status = "not_configured"
    if settings.database_configured:
        try:
            engine = get_engine()
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            db_status = "ok"
        except Exception as exc:  # noqa: BLE001 - report, don't crash health
            db_status = f"error: {type(exc).__name__}"
    payload: dict = {
        "status": "ok",
        "env": settings.env,
        "database": db_status,
        "embeddings_mode": settings.embeddings_mode,
        "embedding_model_id": settings.embedding_model_id,
    }
    # In remote mode, report what the Space last said it had loaded (from the
    # keepalive job's cached /health ping — never a blocking request here).
    if settings.embeddings_mode.strip().lower() == "remote":
        from app.services.space_client import get_space_client

        cached = get_space_client().last_health
        if cached is not None:
            payload["remote_inference"] = {
                "embedding_model_id": cached.get("embedding_model_id"),
                "device": cached.get("device"),
                "app_version": cached.get("app_version"),
            }
        else:
            payload["remote_inference"] = None
    return payload
