# FinIntel — AI Financial Intelligence

FinIntel is an Indian-market research workspace with instrument search, watchlists, interactive charts, company financials, and multi-agent analysis.

**Hosted app**
[Web app](https://ai-financial-intelligence-platf-eklavya-singh-rathores-projects.vercel.app)
· backend on Render · ML inference on a Hugging Face Space · data on Supabase.

---

## Table of contents

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) ·
[Technology stack](#technology-stack) · [AI architecture](#ai-architecture) ·
[News intelligence](#news-intelligence) ·
[Authentication](#authentication) · [Installation](#installation) ·
[Environment variables](#environment-variables) ·
[Local development](#local-development) · [Deployment](#deployment) ·
[Project structure](#project-structure) · [API overview](#api-overview) ·
[Testing](#testing) · [Security](#security) · [Roadmap](#roadmap) ·
[Contributing](#contributing) · [License](#license) ·
[Acknowledgements](#acknowledgements)

---

## Overview

FinIntel is a full-stack platform that turns raw market data into
decision-ready, explainable intelligence. A Next.js frontend reaches an async
FastAPI backend through an authenticated same-origin proxy; heavy ML inference
runs remotely on a GPU-class Hugging Face Space so the always-on API server
stays small and inexpensive. Each research conclusion includes the evidence and reasoning behind it, and every user works in a fully isolated workspace.

The platform is deliberately honest about uncertainty: components **degrade
explicitly** rather than fail. Missing an LLM key disables the agent pipeline but
not the charts; missing a news key drops citations but not answers; every
external data provider falls back to keyless `yfinance`.

## Features

| Capability | Summary |
|---|---|
| **Professional charting** | A Lightweight-Charts trading workstation: intraday → monthly intervals, 7 chart types (candles, Heikin-Ashi, bar, line, area, baseline, hollow), 15 technical indicators, a canvas **drawing-tools engine** (trend lines, rays, Fibonacci, rectangles, measure, text) with select/move/delete, undo/redo, and per-symbol persistence, **Volume Profile**, and a support/resistance overlay. |
| **Multi-agent analysis** | Technical and news analysts, bull and bear researchers, a risk reviewer, and a synthesis agent produce an evidence-based research conclusion. |
| **Consolidated news intelligence** | News is aggregated across NewsAPI, Finnhub, Yahoo Finance, and Alpha Vantage, normalized to one schema, de-duplicated, merged, and ranked by relevance and recency — then fed to both the agents and the retrieval-augmented chat. |
| **Financial research** | Company profiles, income / balance-sheet / cash-flow statements, quarterly changes, peer comparisons, and selected original filings. |
| **Grounded AI chat** | A retrieval-augmented assistant — a full chat page **and** a site-wide floating dock — grounded in market data, agent analyses, and a persisted news corpus, with numbered citations. |
| **Market coverage** | A curated ~100-instrument Nifty universe, per-user watchlists with search/reorder, and **whole-market lazy loading** — search any NSE/BSE symbol and track it on demand via a durable background backfill queue. |
| **Insights** | See research-run status, analyst agreement, latency, token usage, and estimated model cost. |

## Architecture

A modular-monolith backend, a Next.js frontend that reaches it only through an
authenticated same-origin proxy, and remote ML inference on a GPU-class Space.

```
Users ─▶ Vercel (Next.js frontend)
            │   same-origin proxy /api/backend/* forwards the Supabase JWT server-side
            ▼
        Render (FastAPI — slim image, no torch)
        auth · charting/OHLCV · agents · research · RAG · chat · analytics
          ├─▶ Supabase (Postgres 17 + pgvector, Auth)
          ├─▶ Hugging Face Space  (MiniLM embeddings, CPU inference)
          ├─▶ Gemini / OpenAI     (agent + chat LLMs, with automatic failover)
          └─▶ yfinance · NewsAPI · Finnhub · Alpha Vantage (market data & news)
```

**Backend layering** (`backend/app/`):

```
api/routers ─▶ services ─▶ (llm | agents | providers) ─▶ models/db
```

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router, React 19, TypeScript), Tailwind v4 (CSS-variable design tokens), TanStack Query, TradingView Lightweight Charts, next-themes |
| Backend | FastAPI (async), SQLAlchemy 2 + asyncpg, Pydantic, Alembic, APScheduler, structlog |
| Database | Supabase — Postgres 17 + pgvector, Row-Level Security, Supabase Auth (JWT) |
| ML / AI | sentence-transformers (MiniLM, 384-d), Google Gemini and OpenAI |
| Infra | Vercel (frontend), Render (backend, Docker), Hugging Face Spaces (ZeroGPU inference), GitHub Actions (CI + keep-alive) |

## AI architecture

The pipeline uses historical prices, indicators, available cached company fundamentals, recent news, and owner-scoped research memory. It records each agent step and the evidence available at run time. The final report gives a directional research stance and describes uncertainty.

## News intelligence

News is a first-class, multi-provider pipeline rather than a single feed:

- **Providers.** NewsAPI and Yahoo Finance are queried by company name;
  Finnhub and Alpha Vantage (NEWS_SENTIMENT) by ticker. Each provider is
  best-effort and degrades to empty independently, so one outage or an exhausted
  quota never sinks the rest.
- **Normalization.** Every source is mapped to one common schema (title, source,
  timestamp, description, URL), preserving publisher attribution.
- **De-duplication & merge.** Overlapping stories reported by multiple providers
  are merged by normalized title, keeping the richest copy and recording every
  contributing source.
- **Ranking.** The consolidated set is ranked by query/ticker **relevance** and
  then **recency** within the look-back window.
- **Consumption.** The ranked corpus feeds both the agent news analyst and the
  retrieval-augmented chat, and is embedded into a pgvector store so chat
  citations grow with every analysis run.

## Authentication

- **Supabase Auth** issues JWTs; the backend verifies them on every business
  route (local HS256 or remote validation with caching).
- A static **`X-API-Key`** grants a service context for automation and scheduled
  jobs.
- **Continue as guest** opens an isolated temporary workspace. Reloading starts a fresh session. Registered users retain their research runs, conversations, and watchlists.
- **Row-Level Security** is enabled deny-by-default on every table, so the
  auto-generated REST surface is fully locked; all access is mediated by the
  backend, which enforces ownership in application code.

## Installation

**Requirements:** Python 3.12+, Node 20+, and a Postgres 15+ / Supabase database.

```bash
git clone https://github.com/Eklavya-Singh-Rathore/AI-Financial-Intelligence-Trading-Simulation-Platform.git
cd AI-Financial-Intelligence-Trading-Simulation-Platform
cp .env.example .env      # then fill in DATABASE_URL and the keys you have
```

### Backend

```bash
cd backend
python -m venv .venv && .venv/Scripts/activate      # Windows; use bin/activate on Unix
pip install -e ".[dev,local-ml]"                     # local-ml = torch + MiniLM for in-process inference
alembic upgrade head                                 # apply the migration chain
uvicorn app.main:app --reload                        # Swagger UI at http://localhost:8000/docs
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local                           # BACKEND_URL + Supabase public keys
npm run dev                                           # http://localhost:3000
```

## Environment variables

All configuration comes from environment variables; `.env` is git-ignored and
every value is treated as a secret. Copy `.env.example` and fill in what you
have — the app boots with partial configuration and degrades explicitly.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres / Supabase connection string (async `postgresql+asyncpg://…`). |
| `SUPABASE_JWT_SECRET` / `SUPABASE_URL` | Auth token verification. |
| `BACKEND_API_KEY` | Service-context key for the frontend proxy and automation. |
| `GOOGLE_AI_STUDIO_API_KEY` / `OPENAI_API_KEY` | Agent + chat LLMs (with failover). |
| `NEWSAPI_KEY` / `FINNHUB_API_KEY` / `ALPHA_VANTAGE_API_KEY` | News + market-data providers. |
| `EMBEDDINGS_MODE` | `local` (in-process torch) or `remote` (Hugging Face Space). |

See [`docs/environment.md`](docs/environment.md) for the complete reference —
every variable, where it is set, and whether it is a secret.

## Local development

- API calls go through the authenticated same-origin proxy at
  `app/api/backend/[...path]`, so the backend API key and service credentials
  never reach the browser.
- Set `EMBEDDINGS_MODE=local` with the `local-ml` extra for local embeddings, or use `remote` for the Hugging Face Space.
- Database migrations are managed with Alembic (`alembic upgrade head` /
  `alembic revision --autogenerate`).

## Deployment

| Component | Platform | Notes |
|---|---|---|
| Frontend | Vercel | Auto-deploys on push to `main`; root directory `frontend`. |
| Backend | Render (Docker) | Slim, torch-free production image; deploy via the Render dashboard or API. |
| ML inference | Hugging Face Space | MiniLM embeddings served on CPU. |
| Database | Supabase | Postgres 17 + pgvector; migrations applied with Alembic. |

Deployment runbooks live in [`docs/deploy-render.md`](docs/deploy-render.md) and
[`docs/deploy-hf-space.md`](docs/deploy-hf-space.md).

## Project structure

```
backend/            FastAPI application
  app/
    api/routers/    HTTP endpoints (instruments, agents, chat, evaluation, market, watchlists, guest, admin, …)
    services/       business logic (market data, OHLCV resolver, agents, evaluation, research, RAG)
    llm/            LLM client + Gemini/OpenAI failover
    agents/         research orchestration, prompts, risk analysis, explainability
    providers/      capability-based external-data abstraction (yfinance, Finnhub, Alpha Vantage, NewsAPI)
    catalog/        curated instrument universe
    models/ db/     SQLAlchemy ORM + async engine
  alembic/          database migrations
  tests/            unit + database-integration suites
frontend/           Next.js app
  app/              routes (dashboard, instrument detail, agents, insights, chat, login)
  components/        UI primitive library, charting (chart/), assistant dock, command palette
  lib/              typed API client + pure logic (indicators, chart math, drawings) with node:test coverage
docs/               deployment runbooks, environment reference, historical architecture and ADRs
infrastructure/     Docker Compose, the Hugging Face inference Space
```

## API overview

The backend is a REST API documented by an interactive OpenAPI/Swagger UI at
`/docs`. Business routes require a Supabase JWT (or the service `X-API-Key`);
health probes are open. Representative groups:

| Area | Endpoints |
|---|---|
| Instruments & charting | `/instruments/summary`, `/instruments/{symbol}/prices`, `/indicators` |
| Agents | `POST /agents/run`, `/agents/runs/{id}`, `/agents/runs/{id}/explanation` |
| Watchlists | `/watchlists`, `/watchlists/{id}/items`, `/watchlists/{id}/order` |
| Insights | `/evaluation/summary` |
| Chat | `/chat/sessions`, `/chat/sessions/{id}/messages` |
| Market | `/market/search`, `/market/track` |

The frontend never calls these directly — it uses the same-origin proxy at
`/api/backend/*`, which attaches the caller's JWT server-side.

## Testing

```bash
# backend
pytest -m "not slow and not db"    # fast unit suite
pytest -m db                        # database-integration suite (needs a Postgres/Supabase URL)
ruff check app tests && mypy app && bandit -r app

# frontend
npm run typecheck && npm test && npm run build
```

GitHub Actions runs lint → type-check → security scan → unit tests → pgvector
integration tests → frontend build → Docker builds (full **and** the slim
torch-free production image).

## Security

- **Authentication & authorization.** JWT-verified routes, a `service > admin >
  user` role hierarchy, and per-user ownership on every workspace table (chat,
  agent runs, watchlists); cross-user access
  returns `404`.
- **Row-Level Security.** Enabled deny-by-default on every table; the public REST
  surface is locked and all access flows through the backend.
- **Secret hygiene.** All credentials are environment-provided; the frontend
  proxy keeps the backend key and service credentials off the browser; `.env` is
  git-ignored.
- **Guest isolation.** Each guest workspace has its own identity and expires.

## Roadmap

- Options and derivatives analytics.
- Additional exchanges and asset classes beyond the Indian equity universe.
- Richer company and industry coverage in agent runs.
- More detailed research-run monitoring.
- Mobile-optimized layouts for the charting workstation.

## Contributing

1. Fork and branch from `main`.
2. Make focused changes with tests.
3. Ensure all gates pass — backend `ruff` / `mypy` / `pytest`, frontend
   `typecheck` / `test` / `build`.
4. Open a pull request describing the change and its rationale.

## License

Released under the **MIT License** — see [`LICENSE`](LICENSE).

## Acknowledgements

- The TradingAgents research pattern — inspiration for the multi-agent pipeline.
- [Supabase](https://supabase.com/), [Vercel](https://vercel.com/),
  [Render](https://render.com/), and [Hugging Face](https://huggingface.co/) —
  the hosting and data platform.
- `yfinance`, NewsAPI, Finnhub, and Alpha Vantage — market data and news.

---

## Disclaimer

FinIntel is for education and market research. Review the source evidence before relying on an AI-generated conclusion.
