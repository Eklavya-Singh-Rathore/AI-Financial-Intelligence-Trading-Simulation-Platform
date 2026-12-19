"""Synthesize the evidence and independent agent perspectives."""

from app.agents.base import Agent
from app.agents.context import RunContext
from app.agents.outputs import ResearchConclusion


class ResearchSynthesizer(Agent):
    name = "research_synthesizer"
    output_model = ResearchConclusion

    def system_prompt(self, ctx: RunContext) -> str:
        return (
            "Synthesize the technical analysis, news, debate, and risk review into a "
            "bullish, neutral, or bearish research stance. Explain the strongest evidence "
            "on each side, reflect uncertainty in confidence, and identify what would "
            "change the view. Keep the conclusion descriptive and avoid investment advice."
        )

    def user_prompt(self, ctx: RunContext) -> str:
        return (
            f"{ctx.market_brief()}\n\nTechnical view: {ctx.technical}\n"
            f"News view: {ctx.sentiment}\n\n{ctx.debate_transcript()}\n\n"
            f"Risk review: {ctx.risk}"
        )
