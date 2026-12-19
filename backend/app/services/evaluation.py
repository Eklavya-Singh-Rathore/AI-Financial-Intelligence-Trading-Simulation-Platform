"""Operational metrics for recent research runs, scoped to their owner."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.agent_run import AgentMessage, AgentRun

RECENT_RUNS_LIMIT = 200


# --------------------------------------------------------------------------- #
# Pure computation helpers (unit-tested)
# --------------------------------------------------------------------------- #

def compute_agent_stats(
    runs: list[Any], stances: dict[uuid.UUID, dict[str, str]]
) -> dict[str, Any]:
    """Run status counts and technical-versus-news agreement."""
    by_status: dict[str, int] = {}
    agree = disagree = 0
    for run in runs:
        by_status[run.status] = by_status.get(run.status, 0) + 1
        if run.status != "completed":
            continue
        pair = stances.get(run.id) or {}
        tech, news = pair.get("technical_analyst"), pair.get("news_analyst")
        if tech and news:
            if tech == news:
                agree += 1
            else:
                disagree += 1
    total_pairs = agree + disagree
    return {
        "runs_by_status": by_status,
        "stance_agreement_pct": (
            round(agree / total_pairs * 100.0, 1) if total_pairs else None
        ),
        "stance_pairs_evaluated": total_pairs,
    }


def compute_usage(runs: list[Any], avg_msg_latency_ms: float | None) -> dict[str, Any]:
    """Token totals, estimated cost, and timing across the runs window."""
    settings = get_settings()
    calls = input_tokens = output_tokens = 0
    durations: list[float] = []
    for run in runs:
        usage = run.token_usage or {}
        calls += int(usage.get("calls", 0) or 0)
        input_tokens += int(usage.get("input_tokens", 0) or 0)
        output_tokens += int(usage.get("output_tokens", 0) or 0)
        if run.started_at and run.finished_at:
            durations.append((run.finished_at - run.started_at).total_seconds())
    cost = (
        input_tokens / 1_000_000 * settings.llm_cost_input_per_1m
        + output_tokens / 1_000_000 * settings.llm_cost_output_per_1m
    )
    return {
        "runs_window": len(runs),
        "llm_calls": calls,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "est_cost_usd": round(cost, 4),
        "avg_run_seconds": round(sum(durations) / len(durations), 1) if durations else None,
        "avg_message_latency_ms": (
            round(avg_msg_latency_ms) if avg_msg_latency_ms is not None else None
        ),
    }


# --------------------------------------------------------------------------- #
# Data access + assembly
# --------------------------------------------------------------------------- #

async def _recent_runs(
    session: AsyncSession, owner_id: uuid.UUID | None, privileged: bool
) -> list[AgentRun]:
    stmt = select(AgentRun)
    if not privileged:
        stmt = stmt.where(AgentRun.user_id == owner_id)
    stmt = stmt.order_by(AgentRun.created_at.desc()).limit(RECENT_RUNS_LIMIT)
    return list((await session.execute(stmt)).scalars().all())


async def _stances_for(
    session: AsyncSession, run_ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, str]]:
    if not run_ids:
        return {}
    stmt = select(
        AgentMessage.run_id,
        AgentMessage.agent_name,
        AgentMessage.structured["stance"].astext,
    ).where(
        AgentMessage.run_id.in_(run_ids),
        AgentMessage.agent_name.in_(("technical_analyst", "news_analyst")),
    )
    stances: dict[uuid.UUID, dict[str, str]] = {}
    for run_id, agent_name, stance in (await session.execute(stmt)).all():
        if stance:
            stances.setdefault(run_id, {})[agent_name] = stance
    return stances


async def summary(
    session: AsyncSession, *, owner_id: uuid.UUID | None, privileged: bool
) -> dict[str, Any]:
    """The full evaluation payload for GET /evaluation/summary."""
    runs = await _recent_runs(session, owner_id, privileged)
    completed_ids = [r.id for r in runs if r.status == "completed"]
    stances = await _stances_for(session, completed_ids)

    avg_latency = None
    if completed_ids:
        avg_latency = (
            await session.execute(
                select(func.avg(AgentMessage.latency_ms)).where(
                    AgentMessage.run_id.in_(completed_ids)
                )
            )
        ).scalar()
        avg_latency = float(avg_latency) if avg_latency is not None else None

    return {
        "agents": compute_agent_stats(runs, stances),
        "usage": compute_usage(runs, avg_latency),
    }
