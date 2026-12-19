"""AI-evaluation unit tests: the pure compute_* helpers."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from types import SimpleNamespace

from app.services.evaluation import (
    compute_agent_stats,
    compute_usage,
)


def _run(
    status: str = "completed",
    usage: dict | None = None,
    seconds: float | None = 60.0,
) -> SimpleNamespace:
    started = datetime(2026, 7, 16, 10, 0, tzinfo=UTC)
    return SimpleNamespace(
        id=uuid.uuid4(),
        status=status,
        token_usage=usage,
        started_at=started,
        finished_at=(
            started.replace(minute=1) if seconds else None
        ),
    )


def test_agent_stats_counts_and_agreement():
    runs = [
        _run(),
        _run(),
        _run(status="failed"),
    ]
    stances = {
        runs[0].id: {"technical_analyst": "bullish", "news_analyst": "bullish"},
        runs[1].id: {"technical_analyst": "bullish", "news_analyst": "bearish"},
    }
    out = compute_agent_stats(runs, stances)
    assert out["runs_by_status"] == {"completed": 2, "failed": 1}
    assert out["stance_agreement_pct"] == 50.0
    assert out["stance_pairs_evaluated"] == 2


def test_agent_stats_empty():
    out = compute_agent_stats([], {})
    assert out["stance_agreement_pct"] is None


def test_usage_totals_and_cost(monkeypatch):
    from app.core import config

    settings = config.get_settings()
    monkeypatch.setattr(settings, "llm_cost_input_per_1m", 1.0)
    monkeypatch.setattr(settings, "llm_cost_output_per_1m", 10.0)
    runs = [
        _run(usage={"calls": 7, "input_tokens": 500_000, "output_tokens": 100_000}),
        _run(usage={"calls": 7, "input_tokens": 500_000, "output_tokens": 100_000}),
        _run(status="failed", usage=None, seconds=None),
    ]
    out = compute_usage(runs, avg_msg_latency_ms=1234.5)
    assert out["runs_window"] == 3
    assert out["llm_calls"] == 14
    assert out["input_tokens"] == 1_000_000
    assert out["output_tokens"] == 200_000
    assert out["est_cost_usd"] == 3.0  # 1M*1.0/1M + 0.2M*10/1M = 1 + 2
    assert out["avg_run_seconds"] == 60.0
    assert out["avg_message_latency_ms"] == 1234
