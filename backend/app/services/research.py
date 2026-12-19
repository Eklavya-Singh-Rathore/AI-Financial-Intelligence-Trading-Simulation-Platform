"""Financial research (Phase 5): company profiles, statements, earnings.

Data source is yfinance (already the OHLCV provider). Fundamentals are fetched
via ``yf.Ticker(provider_symbol)`` in a worker thread, serialized to plain
JSON, and cached in ``instrument_fundamentals`` with a TTL
(``FUNDAMENTALS_TTL_HOURS``). yfinance is flaky by nature, so every failure
degrades gracefully: serve the stale cache if one exists, else a DB-only
profile built from the instruments table - never raise to the caller
(same philosophy as the news client).

Earnings analysis is DERIVED from the quarterly income statement (revenue /
net-income trend + QoQ/YoY growth) - yfinance's ``earnings_dates`` needs lxml
and is deliberately avoided.
"""

from __future__ import annotations

import asyncio
import math
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pandas as pd
import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.instrument import Instrument
from app.models.research import InstrumentFundamentals
from app.services import market_data

log = structlog.get_logger(__name__)

# Profile keys kept from Ticker.info (curated: identity + valuation basics).
_PROFILE_KEYS = (
    "longName",
    "longBusinessSummary",
    "sector",
    "industry",
    "website",
    "fullTimeEmployees",
    "marketCap",
    "trailingPE",
    "forwardPE",
    "priceToBook",
    "dividendYield",
    "beta",
    "fiftyTwoWeekHigh",
    "fiftyTwoWeekLow",
    "currency",
    "financialCurrency",
)

# Statement line items surfaced to the UI (when present), in display order.
_INCOME_ROWS = (
    "Total Revenue",
    "Gross Profit",
    "Operating Income",
    "Pretax Income",
    "Net Income",
    "Basic EPS",
)
_BALANCE_ROWS = (
    "Total Assets",
    "Total Liabilities Net Minority Interest",
    "Stockholders Equity",
    "Cash And Cash Equivalents",
    "Total Debt",
)
_CASHFLOW_ROWS = (
    "Operating Cash Flow",
    "Investing Cash Flow",
    "Financing Cash Flow",
    "Free Cash Flow",
    "Capital Expenditure",
)


def _clean_number(value: Any) -> float | int | None:
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return int(f) if f.is_integer() and abs(f) < 1e15 else f


def serialize_statement(df: pd.DataFrame | None, keep_rows: tuple[str, ...]) -> dict:
    """DataFrame (rows=line items, cols=period Timestamps) -> plain JSON.

    Output: {"periods": ["2026-03-31", ...], "rows": {"Total Revenue": [v, ...]}}
    NaN/inf -> null; periods newest-first (yfinance's native order).
    """
    if df is None or getattr(df, "empty", True):
        return {"periods": [], "rows": {}}
    periods = [str(pd.Timestamp(c).date()) for c in df.columns]
    rows: dict[str, list[float | int | None]] = {}
    for name in keep_rows:
        if name in df.index:
            rows[name] = [_clean_number(v) for v in df.loc[name].tolist()]
    return {"periods": periods, "rows": rows}


def canonical_statement(value: object) -> dict:
    """Coerce any stored/fallback statement into the canonical
    ``{"periods": [...], "rows": {...}}`` shape.

    Cached rows written by older code paths and the Alpha-Vantage / db-only
    fallbacks can hold ``{}`` or ``None``, but every consumer — the financials
    endpoint, the earnings deriver, the frontend statement table — relies on
    both keys existing, so normalize at this single choke point.
    """
    if not isinstance(value, dict):
        return {"periods": [], "rows": {}}
    periods = value.get("periods")
    rows = value.get("rows")
    return {
        "periods": periods if isinstance(periods, list) else [],
        "rows": rows if isinstance(rows, dict) else {},
    }


def _fetch_from_yfinance(provider_symbol: str) -> dict[str, Any]:
    """Blocking yfinance fetch (call via asyncio.to_thread)."""
    import yfinance as yf

    ticker = yf.Ticker(provider_symbol)
    info = ticker.info or {}
    profile = {k: info.get(k) for k in _PROFILE_KEYS if info.get(k) is not None}
    # Sanitize numbers (yfinance occasionally returns NaN in info).
    for key, value in list(profile.items()):
        if isinstance(value, float):
            profile[key] = _clean_number(value)
    return {
        "profile": profile,
        "income_annual": serialize_statement(ticker.income_stmt, _INCOME_ROWS),
        "income_quarterly": serialize_statement(ticker.quarterly_income_stmt, _INCOME_ROWS),
        "balance_sheet": serialize_statement(ticker.balance_sheet, _BALANCE_ROWS),
        "cashflow": serialize_statement(ticker.cashflow, _CASHFLOW_ROWS),
    }


async def _db_profile(session: AsyncSession, instrument: Instrument) -> dict:
    """Fallback profile from the instruments table alone (always available)."""
    from sqlalchemy import text as sa_text

    sector = industry = None
    if instrument.sector_id:
        sector = (
            await session.execute(
                sa_text("SELECT name FROM sectors WHERE id = :id"), {"id": instrument.sector_id}
            )
        ).scalar_one_or_none()
    if instrument.industry_id:
        industry = (
            await session.execute(
                sa_text("SELECT name FROM industries WHERE id = :id"),
                {"id": instrument.industry_id},
            )
        ).scalar_one_or_none()
    return {
        "longName": instrument.display_name,
        "sector": sector,
        "industry": industry,
        "currency": instrument.currency,
        "country": instrument.country,
        "isin": instrument.isin,
        "listing_date": instrument.listing_date.isoformat() if instrument.listing_date else None,
        "instrument_type": str(instrument.instrument_type),
    }


async def get_fundamentals(
    session: AsyncSession, symbol: str, *, force_refresh: bool = False
) -> dict[str, Any]:
    """Cached fundamentals for a symbol; refreshes when stale; never raises.

    Returns {profile, income_annual, income_quarterly, balance_sheet, cashflow,
    fetched_at, source: yfinance|cache|stale-cache|db-only}.
    """
    instrument = await market_data.get_instrument_by_symbol(session, symbol.upper())
    if instrument is None:
        raise LookupError(f"unknown symbol '{symbol}'")

    row = (
        await session.execute(
            select(InstrumentFundamentals).where(
                InstrumentFundamentals.instrument_id == instrument.id
            )
        )
    ).scalar_one_or_none()

    ttl = timedelta(hours=get_settings().fundamentals_ttl_hours)
    fresh = (
        row is not None and row.fetched_at is not None and datetime.now(UTC) - row.fetched_at < ttl
    )
    if fresh and not force_refresh:
        assert row is not None
        return {
            "profile": row.profile or {},
            "income_annual": canonical_statement(row.income_annual),
            "income_quarterly": canonical_statement(row.income_quarterly),
            "balance_sheet": canonical_statement(row.balance_sheet),
            "cashflow": canonical_statement(row.cashflow),
            "fetched_at": row.fetched_at.isoformat() if row.fetched_at else None,
            "source": "cache",
        }

    provider = await market_data.get_yfinance_provider(session)
    provider_symbol = (
        await market_data.get_provider_symbol(session, instrument.id, provider.id)
    ) or instrument.symbol
    try:
        data = await asyncio.to_thread(_fetch_from_yfinance, provider_symbol)
        if row is None:
            row = InstrumentFundamentals(instrument_id=instrument.id)
            session.add(row)
        row.profile = data["profile"]
        row.income_annual = data["income_annual"]
        row.income_quarterly = data["income_quarterly"]
        row.balance_sheet = data["balance_sheet"]
        row.cashflow = data["cashflow"]
        row.fetched_at = datetime.now(UTC)
        await session.commit()
        log.info("fundamentals_refreshed", symbol=instrument.symbol)
        return {**data, "fetched_at": row.fetched_at.isoformat(), "source": "yfinance"}
    except Exception as exc:  # noqa: BLE001 - research is best-effort
        log.warning("fundamentals_fetch_failed", symbol=instrument.symbol, error=str(exc)[:200])
        if row is not None and row.profile:
            return {
                "profile": row.profile or {},
                "income_annual": canonical_statement(row.income_annual),
                "income_quarterly": canonical_statement(row.income_quarterly),
                "balance_sheet": canonical_statement(row.balance_sheet),
                "cashflow": canonical_statement(row.cashflow),
                "fetched_at": row.fetched_at.isoformat() if row.fetched_at else None,
                "source": "stale-cache",
            }
        # Optional Alpha Vantage enrichment when yfinance had nothing (Phase 6).
        av_profile = await _alpha_vantage_profile(provider_symbol)
        if av_profile:
            return {
                "profile": av_profile,
                "income_annual": canonical_statement(None),
                "income_quarterly": canonical_statement(None),
                "balance_sheet": canonical_statement(None),
                "cashflow": canonical_statement(None),
                "fetched_at": None,
                "source": "alpha_vantage",
            }
        return {
            "profile": await _db_profile(session, instrument),
            "income_annual": canonical_statement(None),
            "income_quarterly": canonical_statement(None),
            "balance_sheet": canonical_statement(None),
            "cashflow": canonical_statement(None),
            "fetched_at": None,
            "source": "db-only",
        }


# Alpha Vantage OVERVIEW field -> our curated profile key.
_AV_PROFILE_MAP = {
    "Name": "longName",
    "Description": "longBusinessSummary",
    "Sector": "sector",
    "Industry": "industry",
    "MarketCapitalization": "marketCap",
    "PERatio": "trailingPE",
    "ForwardPE": "forwardPE",
    "PriceToBookRatio": "priceToBook",
    "DividendYield": "dividendYield",
    "Beta": "beta",
    "52WeekHigh": "fiftyTwoWeekHigh",
    "52WeekLow": "fiftyTwoWeekLow",
    "Currency": "currency",
}


async def _alpha_vantage_profile(provider_symbol: str) -> dict:
    """Best-effort AV OVERVIEW -> profile dict; {} when unavailable/keyless."""
    import asyncio as _asyncio

    from app.providers.alpha_vantage import AlphaVantageProvider

    av = AlphaVantageProvider()
    if not av.available():
        return {}
    bundle = await _asyncio.to_thread(av.fetch_fundamentals, provider_symbol)
    if bundle is None:
        return {}
    profile: dict = {}
    for av_key, our_key in _AV_PROFILE_MAP.items():
        value = bundle.data.get(av_key)
        if value in (None, "", "None", "-"):
            continue
        profile[our_key] = (
            _clean_number(value)
            if our_key != "longName"
            and our_key not in ("longBusinessSummary", "sector", "industry", "currency")
            else value
        )
    return profile


def derive_earnings(income_quarterly: object) -> dict[str, Any]:
    """Compare actual reporting periods, including when a quarter is missing."""
    statement = canonical_statement(income_quarterly)
    periods = statement["periods"]
    rows = statement["rows"]

    def month(period: str) -> int:
        return int(period[:4]) * 12 + int(period[5:7])

    def value(line: str, index: int | None) -> float | None:
        series = rows.get(line)
        if index is None or not isinstance(series, list) or index >= len(series):
            return None
        return _clean_number(series[index])

    def margin(index: int | None) -> float | None:
        revenue = value("Total Revenue", index)
        operating = value("Operating Income", index)
        if revenue and revenue > 0 and operating is not None:
            return operating / revenue * 100
        return None

    def growth(line: str, current: int, base: int | None) -> float | None:
        newer, older = value(line, current), value(line, base)
        if newer is not None and older and older > 0:
            return round((newer / older - 1) * 100, 2)
        return None

    indexed = sorted(
        ((period, i) for i, period in enumerate(periods)
         if isinstance(period, str) and _is_reporting_date(period)),
        reverse=True,
    )
    by_month = {month(period): i for period, i in reversed(indexed)}
    quarters = []
    for period, i in indexed:
        prev = by_month.get(month(period) - 3)
        year_ago = by_month.get(month(period) - 12)
        current_margin, prior_margin, previous_margin = margin(i), margin(year_ago), margin(prev)
        quarters.append({
            "period": period,
            "prior_year_period": periods[year_ago] if year_ago is not None else None,
            "previous_quarter_period": periods[prev] if prev is not None else None,
            "revenue": value("Total Revenue", i),
            "net_income": value("Net Income", i),
            "eps": value("Basic EPS", i),
            "operating_margin_pct": (
                round(current_margin, 2) if current_margin is not None else None
            ),
            "operating_margin_yoy_pp": (
                round(current_margin - prior_margin, 2)
                if current_margin is not None and prior_margin is not None else None
            ),
            "operating_margin_qoq_pp": (
                round(current_margin - previous_margin, 2)
                if current_margin is not None and previous_margin is not None else None
            ),
            "revenue_qoq_pct": growth("Total Revenue", i, prev),
            "revenue_yoy_pct": growth("Total Revenue", i, year_ago),
            "net_income_qoq_pct": growth("Net Income", i, prev),
            "net_income_yoy_pct": growth("Net Income", i, year_ago),
            "eps_yoy_pct": growth("Basic EPS", i, year_ago),
            "eps_qoq_pct": growth("Basic EPS", i, prev),
        })
    return {"quarters": quarters, "latest": quarters[0] if quarters else None}


def _is_reporting_date(value: str) -> bool:
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def cached_quarter_evidence(statement: object, profile: dict | None) -> dict | None:
    latest = derive_earnings(statement)["latest"]
    if latest is None or all(latest[key] is None for key in ("revenue", "net_income", "eps")):
        return None
    return {
        **{key: value for key, value in latest.items() if value is not None},
        "currency": (profile or {}).get("financialCurrency"),
    }
