"""Serve signed-in workspaces from the configured database on localhost."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from dataclasses import replace
from pathlib import Path

import uvicorn
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.api.routers import agents, chat, evaluation, health, instruments, watchlists
from app.core.auth import AuthContext, get_auth
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.base import dispose_engine
from app.schemas.market import UniverseSummaryOut


async def signed_in_user(request: Request) -> AuthContext:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or token.count(".") != 2 or "x-api-key" in request.headers:
        raise HTTPException(401, "A signed-in account is required.")
    auth = await get_auth(request)
    if auth.via not in {"jwt", "jwt_remote"} or auth.user_id is None:
        raise HTTPException(401, "A signed-in account is required.")
    return replace(auth, role="user")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    if not (settings.database_configured and settings.supabase_url and settings.supabase_anon_key):
        raise RuntimeError("Configure DATABASE_URL and Supabase Auth in .env for account access.")
    configure_logging(settings.log_level)
    try:
        yield
    finally:
        await dispose_engine()


app = FastAPI(title="FinIntel local accounts", lifespan=lifespan)
app.dependency_overrides[get_auth] = signed_in_user

workspace = APIRouter(dependencies=[Depends(get_auth)])
for router in (watchlists.router, agents.router, chat.router, evaluation.router, health.router):
    workspace.include_router(router)
workspace.add_api_route(
    "/instruments/summary",
    instruments.universe_summary,
    methods=["GET"],
    response_model=UniverseSummaryOut,
)
app.include_router(workspace)
app.include_router(workspace, prefix="/api/v1", include_in_schema=False)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8002)
