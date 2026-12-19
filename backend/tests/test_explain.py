"""Explainability composition tests (pure - SimpleNamespace stand-ins)."""

from __future__ import annotations

import uuid
from types import SimpleNamespace

from app.agents.explain import compose_explanation


def _msg(seq: int, agent: str, structured: dict | None) -> SimpleNamespace:
    return SimpleNamespace(seq=seq, agent_name=agent, structured=structured)


def _run(**overrides) -> SimpleNamespace:
    base = {
        "id": uuid.uuid4(),
        "symbol": "TCS",
        "status": "completed",
        "final_decision": {
            "confidence": 0.7,
            "summary": "Positive price momentum.",
        },
        "context_snapshot": {
            "as_of": "2026-07-16",
            "price_summary": {"last_close": 4100.0},
            "indicators": {"rsi": 61.2, "sma": 4050.1},
            "headlines": ["[2026-07-15] (Mint) TCS wins deal"],
        },
    }
    base.update(overrides)
    return SimpleNamespace(**base)


MESSAGES = [
    _msg(1, "technical_analyst", {"report": "Uptrend.", "stance": "bullish", "confidence": 0.8}),
    _msg(2, "news_analyst", {"report": "Positive.", "stance": "bullish", "sentiment_score": 0.4,
                             "confidence": 0.6}),
    _msg(3, "bull_researcher", {"argument": "Buy it.", "key_points": ["momentum"]}),
    _msg(4, "bear_researcher", {"argument": "Too hot.", "key_points": ["valuation"]}),
    _msg(5, "risk_manager", {"concerns": ["valuation"], "rationale": "Growth may be priced in."}),

]


def test_compose_full_run():
    ex = compose_explanation(_run(), MESSAGES)
    assert ex["symbol"] == "TCS"
    assert ex["as_of"] == "2026-07-16"
    assert ex["why"] == ["Positive price momentum.", "Growth may be priced in."]
    assert ex["technical"]["stance"] == "bullish"
    assert ex["news"]["sentiment_score"] == 0.4
    assert ex["news"]["headlines"] == ["[2026-07-15] (Mint) TCS wins deal"]
    assert ex["debate"]["bull"] == [{"argument": "Buy it.", "key_points": ["momentum"]}]
    assert ex["debate"]["bear"][0]["key_points"] == ["valuation"]
    assert ex["indicators"]["rsi"] == 61.2
    assert ex["has_snapshot"] is True


def test_compose_pre_snapshot_run_degrades():
    ex = compose_explanation(_run(context_snapshot=None), MESSAGES)
    assert ex["has_snapshot"] is False
    assert ex["indicators"] == {}
    assert ex["news"]["headlines"] == []
    # Message-derived sections still populate.
    assert ex["technical"]["stance"] == "bullish"
    assert ex["why"][1] == "Growth may be priced in."


def test_compose_empty_run():
    run = _run(final_decision=None, context_snapshot=None, status="failed")
    ex = compose_explanation(run, [])
    assert ex["why"] == []
    assert ex["debate"] == {"bull": [], "bear": []}
    assert ex["risk"]["concerns"] == []


def test_compose_multi_round_debate_keeps_all():
    messages = MESSAGES + [
        _msg(8, "bull_researcher", {"argument": "Round 2 bull.", "key_points": []}),
    ]
    ex = compose_explanation(_run(), messages)
    assert len(ex["debate"]["bull"]) == 2
    assert ex["debate"]["bull"][1]["argument"] == "Round 2 bull."


def test_quarter_evidence_links_only_to_a_matching_filing():
    quarter = {"period": "2026-09-30", "revenue_yoy_pct": 10.0}
    run = _run(context_snapshot={"fundamentals": {"sector": "IT", "quarterly_results": quarter}})
    matching = compose_explanation(run, [])
    assert matching["quarterly_results"] == quarter
    assert matching["related_filing"]["period"] == quarter["period"]
    assert matching["fundamentals"] == {"sector": "IT"}

    quarter["period"] = "2026-06-30"
    assert compose_explanation(run, [])["related_filing"] is None
