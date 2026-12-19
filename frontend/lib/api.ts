// Typed client over the same-origin proxy (mirrors the FastAPI pydantic schemas).
import { getGuestSession, isGuestWorkspace, LOCAL_GUEST_HEADER } from "./localGuest";
import { ApiHttpError } from "./apiRetry.mjs";

export type InstrumentSummary = {
  symbol: string;
  display_name: string;
  instrument_type: string;
  last_date: string | null;
  last_close: number | null;
  change_1d_pct: number | null;
  change_5d_pct: number | null;
  change_20d_pct: number | null;
  sparkline: number[];
};

export type UniverseSummary = { items: InstrumentSummary[]; total: number };

export type Watchlist = {
  id: string; name: string; created_at: string; symbols: string[];
};

export type MarketSearchResult = {
  provider_symbol: string; name: string; exchange: string | null;
  asset_type: string | null; already_tracked: boolean;
};

export type TrackResult = {
  symbol: string; provider_symbol: string; created: boolean; job_queued: boolean;
};

export type TrackStatus = {
  symbol: string; status: string; bars: number;
  first_date: string | null; last_date: string | null; error: string | null;
};

export type SummaryParams = {
  q?: string; types?: string; watchlist_id?: string; limit?: number; offset?: number;
};

export type PriceBar = {
  date: string; open: number; high: number; low: number; close: number;
  adj_close: number | null; volume: number;
};

export type IndicatorPoint = { date: string; values: Record<string, number | null> };

export type AgentRun = {
  id: string; symbol: string; status: string; trigger: string;
  llm_provider: string | null; debate_rounds: number;
  final_decision: { stance?: string; confidence?: number; summary?: string } | null;
  token_usage: Record<string, number> | null;
  error: string | null; started_at: string | null; finished_at: string | null;
  created_at: string;
};

export type AgentMessage = {
  seq: number; agent_name: string; content: string;
  structured: Record<string, unknown> | null;
  provider: string | null; model: string | null;
  usage: Record<string, number> | null; latency_ms: number | null; created_at: string;
};

export type ChatSession = { id: string; title: string; created_at: string; updated_at: string };

export type ChatCitation = {
  n: number; title: string; url: string | null;
  published_at: string | null; symbol: string | null;
};

export type ChatMessage = {
  id: string; seq: number; role: string; content: string;
  context: {
    symbols?: string[]; decisions_used?: number; memory_notes_used?: number;
    news_used?: number; citations?: ChatCitation[];
  } | null;
  usage: Record<string, number> | null; latency_ms: number | null; created_at: string;
};

export type ChatTurn = { user_message: ChatMessage; assistant_message: ChatMessage };

export type EvaluationSummary = {
  agents: {
    runs_by_status: Record<string, number>;
    stance_agreement_pct: number | null;
    stance_pairs_evaluated: number;
  };
  usage: {
    runs_window: number;
    llm_calls: number;
    input_tokens: number;
    output_tokens: number;
    est_cost_usd: number;
    avg_run_seconds: number | null;
    avg_message_latency_ms: number | null;
  };
};

export type RunExplanation = {
  run_id: string; symbol: string; status: string; as_of: string | null;
  why: string[];
  technical: { stance?: string; confidence?: number; report?: string };
  news: {
    stance?: string; sentiment_score?: number; confidence?: number;
    report?: string; headlines: string[];
  };
  debate: {
    bull: { argument?: string; key_points: string[] }[];
    bear: { argument?: string; key_points: string[] }[];
  };
  risk: {
    concerns: string[];
    rationale?: string;
  };
  indicators: Record<string, number | null>;
  price_summary: Record<string, number | null>;
  fundamentals: Record<string, string | number>;
  quarterly_results?: (Partial<EarningsQuarter> & { period: string; currency?: string | null }) | null;
  related_filing?: FilingLinks["documents"][number] | null;
  has_snapshot: boolean;
};

// --- Financial research (Phase 5) --------------------------------------------

export type CompanyProfile = {
  symbol: string;
  profile: Record<string, string | number | null>;
  fetched_at: string | null;
  source: string;
};

export type FinancialStatement = {
  symbol: string; period: string; statement: string;
  // periods/rows can be absent in degraded payloads (db-only / provider
  // fallbacks, pre-normalization caches) — consumers must treat missing as
  // empty, never assume presence.
  data: { periods?: string[]; rows?: Record<string, (number | null)[]> };
  currency?: string | null;
  fetched_at: string | null; source: string;
};

export type EarningsQuarter = {
  period: string; revenue: number | null; net_income: number | null; eps: number | null;
  revenue_qoq_pct: number | null; revenue_yoy_pct: number | null;
  net_income_qoq_pct: number | null; net_income_yoy_pct: number | null;
  prior_year_period?: string | null;
  previous_quarter_period?: string | null;
  operating_margin_pct?: number | null;
  operating_margin_yoy_pp?: number | null;
  operating_margin_qoq_pp?: number | null;
  eps_yoy_pct?: number | null;
  eps_qoq_pct?: number | null;
};

export type EarningsOut = {
  symbol: string; quarters: EarningsQuarter[]; latest: EarningsQuarter | null;
  fetched_at: string | null; source: string;
  currency?: string | null;
};

export type FilingLinks = {
  documents: { title: string; kind: string; period: string; url: string }[];
  investor_reports: string | null;
  exchange_reports: string | null;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("content-type", "application/json");
  if (isGuestWorkspace()) headers.set(LOCAL_GUEST_HEADER, await getGuestSession());
  const res = await fetch(`/api/backend/${path}`, {
    ...init,
    headers,
  });
  if (!res.ok) {
    let detail = `${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail ?? JSON.stringify(body);
    } catch { /* keep status */ }
    throw new ApiHttpError(res, detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; database: string }>("health"),
  summary: (params?: SummaryParams) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.types) qs.set("types", params.types);
    if (params?.watchlist_id) qs.set("watchlist_id", params.watchlist_id);
    if (params?.limit !== undefined) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const suffix = qs.size ? `?${qs}` : "";
    return request<UniverseSummary>(`instruments/summary${suffix}`);
  },
  prices: (symbol: string, limit = 400, interval?: string) =>
    request<{ symbol: string; bars: PriceBar[] }>(
      `instruments/${encodeURIComponent(symbol)}/prices?limit=${limit}${interval ? `&interval=${interval}` : ""}`,
    ),
  indicators: (symbol: string, names: string, interval?: string) =>
    request<{ points: IndicatorPoint[] }>(
      `instruments/${encodeURIComponent(symbol)}/indicators?names=${names}${interval ? `&interval=${interval}` : ""}`,
    ),
  ingest: () =>
    request<{ status: string }>("ingest/run", {
      method: "POST",
      body: JSON.stringify({ background: true, days: 30 }),
    }),
  runs: () => request<AgentRun[]>("agents/runs"),
  run: (id: string) => request<AgentRun>(`agents/runs/${id}`),
  runMessages: (id: string) => request<AgentMessage[]>(`agents/runs/${id}/messages`),
  runExplanation: (id: string) => request<RunExplanation>(`agents/runs/${id}/explanation`),
  evaluationSummary: () => request<EvaluationSummary>("evaluation/summary"),
  startRun: (symbol: string) =>
    request<AgentRun>("agents/run", { method: "POST", body: JSON.stringify({ symbol }) }),
  marketSearch: (q: string) =>
    request<{ results: MarketSearchResult[] }>(`market/search?q=${encodeURIComponent(q)}`),
  marketTrack: (symbol: string) =>
    request<TrackResult>("market/track", { method: "POST", body: JSON.stringify({ symbol }) }),
  trackStatus: (symbol: string) =>
    request<TrackStatus>(`market/track/${encodeURIComponent(symbol)}/status`),
  watchlists: () => request<Watchlist[]>("watchlists"),
  createWatchlist: (name: string) =>
    request<Watchlist>("watchlists", { method: "POST", body: JSON.stringify({ name }) }),
  renameWatchlist: (id: string, name: string) =>
    request<Watchlist>(`watchlists/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  deleteWatchlist: (id: string) => request<void>(`watchlists/${id}`, { method: "DELETE" }),
  addWatchlistItem: (id: string, symbol: string) =>
    request<Watchlist>(`watchlists/${id}/items`, {
      method: "POST",
      body: JSON.stringify({ symbol }),
    }),
  removeWatchlistItem: (id: string, symbol: string) =>
    request<Watchlist>(`watchlists/${id}/items/${encodeURIComponent(symbol)}`, {
      method: "DELETE",
    }),
  reorderWatchlist: (id: string, symbols: string[]) =>
    request<Watchlist>(`watchlists/${id}/order`, {
      method: "PATCH",
      body: JSON.stringify({ symbols }),
    }),
  profile: (symbol: string) =>
    request<CompanyProfile>(`instruments/${encodeURIComponent(symbol)}/profile`),
  financials: (symbol: string, period: string, statement: string) =>
    request<FinancialStatement>(
      `instruments/${encodeURIComponent(symbol)}/financials?period=${period}&statement=${statement}`,
    ),
  earnings: (symbol: string) =>
    request<EarningsOut>(`instruments/${encodeURIComponent(symbol)}/earnings`),
  filings: (symbol: string) =>
    request<FilingLinks>(`instruments/${encodeURIComponent(symbol)}/filings`),
  chatSessions: () => request<ChatSession[]>("chat/sessions"),
  createChat: () => request<ChatSession>("chat/sessions", { method: "POST" }),
  deleteChat: (id: string) => request<void>(`chat/sessions/${id}`, { method: "DELETE" }),
  chatMessages: (id: string) => request<ChatMessage[]>(`chat/sessions/${id}/messages`),
  sendChat: (id: string, content: string) =>
    request<ChatTurn>(`chat/sessions/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),
};

export function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined) return "–";
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return "–";
  return v.toLocaleString("en-IN", { maximumFractionDigits: digits });
}

export function polarity(v: number | null | undefined): string {
  if (v === null || v === undefined || v === 0) return "text-ink-2";
  return v > 0 ? "text-gain" : "text-loss";
}
