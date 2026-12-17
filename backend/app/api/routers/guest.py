"""Guest workspace reset endpoint (Phase 7).

A signed-in caller wipes their OWN workspace so each guest session starts clean.
Self-scoped: it can only ever delete rows owned by the authenticated user_id, so
it is safe for any account (it never touches other users' data).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthContext, get_auth
from app.db.base import get_session
from app.services import guest_service, guest_sessions

router = APIRouter(prefix="/guest", tags=["guest"])
entry_router = APIRouter(prefix="/guest", tags=["guest"])

Auth = Annotated[AuthContext, Depends(get_auth)]


@entry_router.put("/session")
async def start_guest_session(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    return {"token": await guest_sessions.open_workspace()}


@router.delete("/session", status_code=204)
async def end_guest_session(auth: Auth) -> Response:
    if auth.via != "guest" or auth.user_id is None:
        raise HTTPException(403, "Only a guest session can be closed here.")
    await guest_sessions.close_workspace(auth.user_id)
    return Response(status_code=204)


@router.post("/reset")
async def reset_workspace(auth: Auth, session: AsyncSession = Depends(get_session)) -> dict:
    """Clear all workspace data owned by the authenticated caller."""
    if auth.user_id is None:
        raise HTTPException(status_code=400, detail="reset requires a signed-in user")
    deleted = await guest_service.reset_workspace(session, auth.user_id)
    return {"ok": True, "deleted": deleted}
