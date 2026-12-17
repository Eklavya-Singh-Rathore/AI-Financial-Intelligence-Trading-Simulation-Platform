"""Expiring guest capabilities. Only token hashes are stored."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from app.db.base import get_sessionmaker
from app.services.guest_service import reset_workspace

TOKEN_PREFIX = "fg_"
LIFETIME = timedelta(hours=2)
CLEANUP_GRACE = timedelta(minutes=15)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def open_workspace() -> str:
    token = TOKEN_PREFIX + secrets.token_urlsafe(32)
    expiry = datetime.now(UTC) + LIFETIME
    async with get_sessionmaker()() as session:
        await session.execute(text("""
            INSERT INTO guest_sessions(owner_id, token_hash, expires_at, cleanup_at)
            VALUES (:owner, :digest, :expiry, :cleanup)
        """), {"owner": uuid.uuid4(), "digest": token_hash(token), "expiry": expiry,
              "cleanup": expiry + CLEANUP_GRACE})
        await session.commit()
    return token


async def resolve_workspace(token: str) -> uuid.UUID | None:
    if len(token) != len(TOKEN_PREFIX) + 43:
        return None
    async with get_sessionmaker()() as session:
        owner = await session.scalar(text("""
            SELECT owner_id FROM guest_sessions WHERE token_hash = :digest AND expires_at > now()
        """), {"digest": token_hash(token)})
        return owner if isinstance(owner, uuid.UUID) else None


async def close_workspace(owner: uuid.UUID) -> None:
    now = datetime.now(UTC)
    async with get_sessionmaker()() as session:
        await session.execute(text("""
            UPDATE guest_sessions SET expires_at = LEAST(expires_at, :now),
                cleanup_at = LEAST(cleanup_at, :cleanup)
            WHERE owner_id = :owner
        """), {"owner": owner, "now": now, "cleanup": now + CLEANUP_GRACE})
        await session.commit()


async def purge_expired_workspaces() -> None:
    async with get_sessionmaker()() as session:
        owners = (await session.scalars(text("""
            SELECT owner_id FROM guest_sessions WHERE cleanup_at <= now()
            ORDER BY cleanup_at LIMIT 100
        """))).all()
        for owner in owners:
            await reset_workspace(session, owner)
            await session.execute(
                text("DELETE FROM guest_sessions WHERE owner_id = :owner"), {"owner": owner}
            )
            await session.commit()
