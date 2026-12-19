"""ORM models package.

Importing this package registers FinIntel's active models on the declarative
``Base`` metadata.
"""

from app.models.agent_run import AgentEmbedding, AgentMessage, AgentRun
from app.models.chat import ChatMessage, ChatSession
from app.models.ingest_job import IngestJob
from app.models.instrument import Instrument
from app.models.price_bar import PriceBar
from app.models.provider import DataProvider, InstrumentProviderMapping
from app.models.research import InstrumentFundamentals, ResearchDocument
from app.models.watchlist import Watchlist, WatchlistItem

__all__ = [
    "Instrument",
    "PriceBar",
    "DataProvider",
    "InstrumentProviderMapping",
    "AgentRun",
    "AgentMessage",
    "AgentEmbedding",
    "ChatSession",
    "ChatMessage",
    "InstrumentFundamentals",
    "ResearchDocument",
    "Watchlist",
    "WatchlistItem",
    "IngestJob",
]
