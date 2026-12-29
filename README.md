# FinIntel

FinIntel is an Indian equity research workspace for exploring market data, reading company financials, and running multi-agent analysis.

[Open FinIntel](https://ai-financial-intelligence-platf-eklavya-singh-rathores-projects.vercel.app/) · [API documentation](https://stock-ai-backend-gv17.onrender.com/docs)

Choose **Continue as Guest** for a temporary workspace. Sign in to save watchlists, conversations, and research runs. Reloading in guest mode starts a fresh workspace.

## What you can do

| Area | Features |
| --- | --- |
| Market dashboard | Browse market breadth and index performance, search for instruments, and organize watchlists. Track additional instruments on demand. |
| Charts | Switch intervals and chart types, use indicators and drawing tools, overlay support and resistance, and compare returns with the Nifty 50. |
| Company research | Review profiles, quarterly results and what changed, financial statements, peers, and available filings. |
| Agents | Run technical and news analysis, read the bull and bear cases, and review the risks and final research conclusion. The transcript shows each step. |
| Research chat | Ask about instruments, company filings, news, and previous analyses. Replies can include numbered source citations. |
| Insights | Review run status, analyst agreement, latency, token usage, and estimated model cost. |

The app has Light, Dark, and System themes.

## How it works

A Next.js app on Vercel proxies requests to FastAPI on Render. Supabase provides authentication and PostgreSQL storage. The backend collects prices, fundamentals, and news from providers including Yahoo Finance, NewsAPI, Finnhub, and Alpha Vantage, depending on the endpoint and configuration.

| Component | Production role |
| --- | --- |
| Vercel | Next.js frontend, TypeScript, TanStack Query, and TradingView Lightweight Charts. |
| Render | FastAPI backend, market data and research services, agent orchestration, and scheduled jobs. |
| Supabase | Auth, saved workspace data, and pgvector storage for research and news embeddings. |
| Gemini and OpenAI | Gemini generates agent reports and chat replies. OpenAI can serve as a fallback when configured and available. |
| Hugging Face Space | Serves 384-dimensional MiniLM embeddings on CPU for semantic news retrieval and research memory. |
| GitHub Actions | Runs frontend, backend, database integration, and Docker checks. Entry requests wake the backend on demand. |

The Hugging Face Space lets the Render image run without PyTorch. It turns text into vectors for similarity search. Gemini or the configured fallback generates the written answers. When embeddings are unavailable, semantic retrieval and memory may be limited.

After Render goes idle, guest entry and sign-in show a startup message while the API and database become ready. A failed startup can be retried from the same screen. [Render free service behavior](https://render.com/docs/free#spinning-down-on-idle)

## Run locally

Use **Python 3.12**, **Node.js 22**, and **Docker Compose** for the steps below. The database container includes pgvector and loads the base schema when it creates a new database.

```bash
git clone https://github.com/Eklavya-Singh-Rathore/AI-Financial-Intelligence-Trading-Simulation-Platform.git
cd AI-Financial-Intelligence-Trading-Simulation-Platform
docker compose -f infrastructure/docker-compose.yml up -d db
cp .env.example .env
cp frontend/.env.example frontend/.env.local
```

Set `DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/findb` in `.env` for the Compose database. For a local development setup, clear unused placeholder credentials. Set `LLM_PROVIDER=fake` to try the AI flows without model credentials, or configure `GOOGLE_AI_STUDIO_API_KEY` to use Gemini. Configure the Supabase URL and public key in both environment files to test account sign-in. See the [environment variable reference](docs/environment.md) for the exact variable names.

Start FastAPI from the `backend` directory.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
alembic upgrade head
uvicorn app.main:app --reload
```

In Windows PowerShell, activate the environment with `.\.venv\Scripts\Activate.ps1`.

Start Next.js from `frontend` in another terminal.

```bash
cd frontend
npm ci
npm run dev
```

Open [the local app](http://localhost:3000). The local proxy points to FastAPI at `http://127.0.0.1:8000` by default. To populate a fresh database, open [local Swagger](http://localhost:8000/docs) and call `POST /admin/catalog/sync` with `{"backfill": true, "backfill_days": 30}`. If you set a development `API_KEY`, supply it in the `X-API-Key` header.

For local MiniLM inference, install `.[dev,local-ml]`. For remote embeddings, configure `EMBEDDINGS_MODE=remote` and the Space credentials on the backend. [Hugging Face deployment guide](docs/deploy-hf-space.md)

## Repository layout

```text
frontend/                  Next.js application and chart components
backend/                   FastAPI, data providers, agents, and Alembic migrations
infrastructure/            Local Docker Compose and Hugging Face Space source
scripts/                   Base database schema and local development tools
docs/                      Deployment guides and project documentation
```

## Checks

```bash
# From backend/
ruff check app tests
mypy app
pytest -m "not slow and not db"

# From frontend/
npm run typecheck
npm test
npm run build
```

Database integration tests run against a disposable PostgreSQL database with pgvector and the project migrations applied. See the [Render deployment guide](docs/deploy-render.md) for the hosted backend.

## License

[MIT](LICENSE). The TradingAgents research pattern informed the multi-agent workflow.

FinIntel is for education and market research. Review source evidence before relying on generated analysis.
