"""Qualitative risk review for the research pipeline."""

from app.agents.base import Agent
from app.agents.context import RunContext
from app.agents.outputs import RiskAssessment


class RiskManager(Agent):
    name = "risk_manager"
    output_model = RiskAssessment

    def system_prompt(self, ctx: RunContext) -> str:
        return (
            "Review the evidence for material risks, conflicting signals, stale inputs, "
            "and gaps in coverage. Explain their implications for confidence in the analysis."
        )

    def user_prompt(self, ctx: RunContext) -> str:
        return f"{ctx.market_brief()}\n\nDebate:\n{ctx.debate_transcript()}"
