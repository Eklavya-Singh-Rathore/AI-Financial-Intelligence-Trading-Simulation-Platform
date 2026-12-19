"""Run FinIntel's real API against a disposable loopback-only PostgreSQL database."""

from __future__ import annotations

import asyncio
import os
import re
import secrets
import sys
import time
import uuid
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import httpx
import structlog
import uvicorn
from fastapi import HTTPException, Request, Response
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import get_settings

SOURCE_KEY = get_settings().api_key
os.environ.update(
    ENV="development",
    DATABASE_URL="postgresql+asyncpg://postgres:postgres@127.0.0.1:55442/postgres?ssl=disable&prepared_statement_cache_size=0",
    API_KEY="",
    ENABLE_SCHEDULER="false",
    LOCAL_GUEST_PREVIEW="true",
    DB_STATEMENT_CACHE_SIZE="0",
)
os.environ.setdefault("GEMINI_MODEL", "gemini-3.1-flash-lite")
get_settings.cache_clear()

from app.catalog.curated import CURATED_UNIVERSE, NIFTY_BANK
from app.core.auth import AuthContext, get_auth
from app.db import base as database
from app.db.base import get_engine, get_sessionmaker
from app.main import app
from app.models.agent_run import AgentRun
from app.models.price_bar import PriceBar
from app.services.data_ingest import ingest_all
from app.services.guest_service import reset_workspace
from app.services.instrument_admin import sync_catalog
from app.services.market_data import universe_summary

# PGlite multiplexes one PostgreSQL connection. Keep one SQLAlchemy connection
# and unique prepared-statement names so guest requests don't overwrite each other.
database._engine = create_async_engine(
    get_settings().async_database_url,
    pool_size=1,
    max_overflow=0,
    connect_args={
        "statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__guest_{uuid.uuid4().hex}__",
    },
)
database._sessionmaker = async_sessionmaker(database._engine, expire_on_commit=False)

MARKET_SOURCE = "https://stock-ai-backend-gv17.onrender.com"
HIGHLIGHTED = {
    "RELIANCE", "TCS", "HDFCBANK", "ITC", "INFY", "ICICIBANK", "NIFTY50", "SENSEX", "NIFTYBANK",
    "SBIN", "GOLD", "SILVER", "TATAMOTORS", "TATASTEEL", "LT", "WIPRO",
    "AXISBANK", "NIFTYBEES", "BAJFINANCE", "MARUTI", "BHARTIARTL", "SUNPHARMA",
    "ADANIENT", "HINDUNILVR", "KOTAKBANK", "NTPC",
}


async def seed_public_market_snapshot() -> None:
    """Copy only public instrument names and historical bars through the read API."""
    async with get_engine().connect() as conn:
        if (await conn.execute(text("select count(*) from price_bars"))).scalar_one():
            return
    if not SOURCE_KEY:
        raise RuntimeError("Set the existing market backend API key before seeding the guest database.")
    async with httpx.AsyncClient(base_url=MARKET_SOURCE, headers={"X-API-Key": SOURCE_KEY}, timeout=50) as client:
        response = await client.get("/instruments/summary", params={"limit": 100})
        response.raise_for_status()
        universe = response.json()
        available = [r for r in universe["items"] if r["last_close"] is not None]
        priority = [row for row in available if row["symbol"] in HIGHLIGHTED]
        for offset in range(100, min(universe["total"], 400), 100):
            response = await client.get("/instruments/summary", params={"limit": 100, "offset": offset})
            response.raise_for_status()
            priority.extend(
                row for row in response.json()["items"]
                if row["symbol"] in HIGHLIGHTED and row["last_close"] is not None
            )
        selected = list({row["symbol"]: row for row in [*available[:16], *priority]}.values())
        semaphore = asyncio.Semaphore(5)

        async def history(row: dict) -> tuple[dict, list[dict]]:
            async with semaphore:
                response = await client.get(
                    f"/instruments/{quote(row['symbol'], safe='')}/prices",
                    params={"limit": 500, "interval": "1D"},
                )
                response.raise_for_status()
                return row, response.json()["bars"]

        histories = await asyncio.gather(*(history(row) for row in selected))
    if not any(bars for _, bars in histories):
        raise RuntimeError("The source returned no historical prices for the guest preview.")

    async with get_engine().begin() as conn:
        await conn.execute(text("create table if not exists sectors (id uuid primary key, name varchar not null)"))
        exchange_id = (await conn.execute(text("""
            insert into exchanges (code, name, country, timezone, currency)
            values ('NSE', 'National Stock Exchange', 'IN', 'Asia/Kolkata', 'INR')
            on conflict (code) do update set name=excluded.name returning id
        """))).scalar_one()
        provider_id = (await conn.execute(text("""
            insert into data_providers (code, name)
            values ('yfinance', 'Yahoo Finance market snapshot')
            on conflict (code) do update set name=excluded.name returning id
        """))).scalar_one()
        for row, bars in histories:
            symbol = row["symbol"]
            inst_id = (await conn.execute(text("""
                insert into instruments (symbol, display_name, instrument_type, exchange_id, currency, country)
                values (:symbol, :name, cast(:kind as instrument_type), :exchange_id, 'INR', 'IN')
                on conflict (symbol) do update set display_name=excluded.display_name returning id
            """), {"symbol": symbol, "name": row["display_name"], "kind": row["instrument_type"], "exchange_id": exchange_id})).scalar_one()
            if row["instrument_type"] in {"equity", "etf"}:
                await conn.execute(text("""
                    insert into instrument_provider_mappings
                        (instrument_id, provider_id, provider_symbol, is_primary)
                    values (:instrument, :provider, :symbol, true)
                    on conflict (instrument_id, provider_id) do nothing
                """), {"instrument": inst_id, "provider": provider_id, "symbol": f"{symbol}.NS"})
            if bars:
                await conn.execute(insert(PriceBar.__table__).on_conflict_do_nothing(), [
                    {
                        "id": uuid.uuid4(), "instrument_id": inst_id, "provider_id": provider_id,
                        "date": date.fromisoformat(bar["date"][:10]), "timeframe": "daily",
                        "open": bar["open"], "high": bar["high"], "low": bar["low"],
                        "close": bar["close"], "adj_close": bar["adj_close"],
                        "volume": bar["volume"], "currency": "INR",
                    }
                    for bar in bars
                ])
    print(f"Loaded historical prices for {len(histories)} instruments into the guest database.", flush=True)


@dataclass
class Guest:
    owner: uuid.UUID
    last_seen: float
    closing: bool = False


_sessions: dict[str, Guest] = {}
_lifetime = 30 * 60
_log = structlog.get_logger(__name__)


async def seed_nifty_bank() -> None:
    """Fill a missing benchmark using the existing provider and snapshot date."""
    async with get_sessionmaker()() as session:
        indices = (await universe_summary(session, types=["index"]))["items"]
        if any(
            row["symbol"] in {"NIFTYBANK", "BANKNIFTY", "NSEBANK"} and row["last_close"] is not None
            for row in indices
        ):
            return
        as_of = max((row["last_date"] for row in indices if row["last_date"]), default=date.today())
        await session.commit()
        catalog = await sync_catalog(session, entries=(NIFTY_BANK,))
        if catalog.errors:
            _log.warning("guest_benchmark_catalog_failed", errors=catalog.errors)
            return
        result = await ingest_all(session, symbols=[NIFTY_BANK.symbol], end=as_of, days=90)
        if not result.total_fetched:
            _log.warning("guest_benchmark_history_unavailable", symbol=NIFTY_BANK.symbol)


async def seed_from_market_provider() -> None:
    """Keep local guest research available when the hosted snapshot is down."""
    entries = tuple(entry for entry in CURATED_UNIVERSE if entry.symbol in HIGHLIGHTED)
    async with get_sessionmaker()() as session:
        catalog = await sync_catalog(session, entries=entries)
        if catalog.errors:
            _log.warning("guest_fallback_catalog_incomplete", errors=catalog.errors)
        result = await ingest_all(session, symbols=[entry.symbol for entry in entries], days=740)
        if not result.total_fetched:
            _log.warning("guest_fallback_history_unavailable")


async def clean_expired() -> None:
    while True:
        for token, guest in list(_sessions.items()):
            if not guest.closing and time.monotonic() - guest.last_seen < _lifetime:
                continue
            guest.closing = True
            try:
                async with get_sessionmaker()() as db:
                    running = await db.scalar(select(AgentRun.id).where(
                        AgentRun.user_id == guest.owner, AgentRun.status.in_(("pending", "running"))
                    ).limit(1))
                    if not running:
                        await reset_workspace(db, guest.owner)
                        _sessions.pop(token, None)
            except Exception as exc:
                _log.warning("guest_cleanup_retry", error_type=type(exc).__name__)
        await asyncio.sleep(30)


def is_public_market_read(request: Request) -> bool:
    if request.method != "GET":
        return False
    path = request.url.path.removeprefix("/api/v1")
    if path == "/instruments":
        return True
    if path == "/instruments/summary":
        return "watchlist_id" not in request.query_params
    return bool(re.fullmatch(
        r"/instruments/[^/]+/(prices|indicators|profile|financials|earnings|filings)",
        path,
    ))


async def preview_auth(request: Request) -> AuthContext:
    token = request.headers.get("authorization", "").removeprefix("Bearer ")
    guest = _sessions.get(token)
    now = time.monotonic()
    if guest and not guest.closing and now - guest.last_seen < _lifetime:
        guest.last_seen = now
        return AuthContext(user_id=guest.owner, role="user", via="local_guest")
    if token.count(".") == 2 and is_public_market_read(request):
        auth = await get_auth(request)
        if auth.via in {"jwt", "jwt_remote"}:
            return auth
    raise HTTPException(401, "A valid preview session is required.")


app.dependency_overrides[get_auth] = preview_auth


@app.put("/local-guest/session")
async def open_session() -> dict[str, str]:
    if len(_sessions) >= 128:
        raise HTTPException(503, "The local guest preview is at capacity.")
    token = secrets.token_urlsafe(32)
    _sessions[token] = Guest(uuid.uuid4(), time.monotonic())
    return {"token": token}


@app.delete("/local-guest/session", status_code=204)
async def close_session(request: Request) -> Response:
    guest = _sessions.get(request.headers.get("authorization", "").removeprefix("Bearer "))
    if guest:
        guest.closing = True
    return Response(status_code=204)


_normal_lifespan = app.router.lifespan_context


@asynccontextmanager
async def guest_lifespan(application):
    if SOURCE_KEY:
        try:
            await seed_public_market_snapshot()
        except httpx.HTTPError as exc:
            _log.warning("guest_hosted_snapshot_unavailable", error_type=type(exc).__name__)
            await seed_from_market_provider()
    else:
        await seed_from_market_provider()
    await seed_nifty_bank()
    async with _normal_lifespan(application):
        cleanup = asyncio.create_task(clean_expired())
        try:
            yield
        finally:
            cleanup.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup


app.router.lifespan_context = guest_lifespan

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8001)
