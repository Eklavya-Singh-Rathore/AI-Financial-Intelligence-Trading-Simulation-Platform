# Backend deployment — Render

The backend runs as a **Render free-tier web service** built from
[`backend/Dockerfile.render`](../backend/Dockerfile.render) — the slim image
with MiniLM embeddings served by the Hugging Face Space. Set
`EMBEDDINGS_MODE=remote` to use the Space. The backend serves authentication,
market data, research, agent runs, news retrieval, and chat.
[Hugging Face deployment](deploy-hf-space.md)

```
Vercel frontend ──BACKEND_URL──► Render web service ──INFERENCE_SPACE_URL──► HF Space
                                       │
                                       └────────► Supabase / Gemini / OpenAI / NewsAPI / yfinance
```

## Why the free tier works (evaluation summary)

| Constraint (Free instance) | Measured / design response |
|---|---|
| 512 MB RAM | the slim image delegates embeddings to the Space |
| 0.1 CPU | LLM work runs through external providers |
| Sleeps after 15 min idle | Entry requests wake the backend and wait for database readiness |
| 750 instance-hours/month | covers exactly one always-awake service |
| Ephemeral disk | nothing is persisted locally (DB = Supabase; models = Space) |
| May restart anytime | startup sweep marks orphaned agent runs failed; ingest is idempotent |

The unmodified full image (`backend/Dockerfile`, torch + local inference)
needs a ≥2 GB host — on Render that is the Standard plan (~$25/mo), or any
Docker VM via `infrastructure/docker-compose.prod.yml`.

## Service configuration (source of truth: [`render.yaml`](../render.yaml))

- **Type/runtime:** web service, Docker; `dockerfilePath: backend/Dockerfile.render`,
  `dockerContext: backend`
- **Plan/region:** `free`, `singapore` (closest to Supabase ap-south-1 Mumbai)
- **Health check:** `/live` (Render probes it; the container binds Render's
  injected `$PORT`)
- **Auto-deploy:** on every push to `main`
- **Env vars:** plain values live in `render.yaml`; secrets are `sync: false`
  and must be set in the dashboard/API. Full reference:
  [docs/environment.md](environment.md)
- **`DATABASE_URL` must be the Supabase *pooler* URL** —
  `postgresql+asyncpg://postgres.<ref>:<pw>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`.
  Render egress is IPv4-only and Supabase direct hosts (`db.<ref>.supabase.co`)
  resolve to IPv6 only → the app boots but every DB call fails with `OSError`
  (found the hard way on first deploy). The backend auto-detects pooler URLs
  and disables the asyncpg statement cache for PgBouncer compatibility.

`CORS_ORIGINS` stays **unset** on purpose: browsers only ever call the Vercel
same-origin proxy, which forwards server-side — no cross-origin browser
requests reach Render.

## Deploying

### Path A — Blueprint (dashboard)

1. Render → **New → Blueprint** → connect the GitHub repo → Render reads
   `render.yaml`.
2. Fill in the `sync: false` secrets when prompted (see table in
   [docs/environment.md](environment.md)).
3. Apply. First build takes a few minutes; the service URL is
   `https://<service-name>.onrender.com`.

### Path B — REST API

With a Render API key (`rnd_...`):

```bash
# owner id
curl -s -H "Authorization: Bearer $RENDER_API_KEY" https://api.render.com/v1/owners
# create the service (payload mirrors render.yaml)
curl -s -X POST https://api.render.com/v1/services \
  -H "Authorization: Bearer $RENDER_API_KEY" -H "Content-Type: application/json" \
  -d @service.json
# set/replace env vars
curl -s -X PUT https://api.render.com/v1/services/<srv-id>/env-vars \
  -H "Authorization: Bearer $RENDER_API_KEY" -H "Content-Type: application/json" \
  -d @env-vars.json
# trigger + watch deploys
curl -s -X POST https://api.render.com/v1/services/<srv-id>/deploys \
  -H "Authorization: Bearer $RENDER_API_KEY"
curl -s "https://api.render.com/v1/services/<srv-id>/deploys?limit=1" \
  -H "Authorization: Bearer $RENDER_API_KEY"
```

> Rotate any API key that was ever shared in chat/e-mail after the deployment
> is done (Render dashboard → Account Settings → API Keys).

## On-demand startup

Free instances sleep after 15 minutes without inbound traffic. When a visitor
submits guest entry or account access, the browser requests the public Render
health endpoint once, without credentials. This starts the service even when
Render throttles the Vercel request. Vercel respects rate limits and waits for
the API and database to be ready before entering the workspace. The inference Space is needed only for research
features that use embeddings and already wakes on the first such request.

Scheduled ingestion runs when the backend is up. A free instance that is
asleep at the scheduled time can miss that run.

## Database migrations

Migrations stay **manual** (the free tier has no SSH/pre-deploy hooks):

```bash
cd backend && alembic upgrade head   # run from a dev machine against Supabase
```

Check the target database with `alembic current` and apply pending migrations
before serving a new release.

## Verification checklist

```bash
BASE=https://<service>.onrender.com
curl -s $BASE/live                     # {"status":"alive"}
curl -s $BASE/health                   # database:"ok", embeddings_mode:"remote"
curl -s $BASE/instruments              # 401 without credentials (auth matrix)
curl -s -H "X-API-Key: $API_KEY" $BASE/instruments                        # tracked universe (16 pre-sync; ~100 after POST /admin/catalog/sync)
curl -s -H "X-API-Key: $API_KEY" "$BASE/instruments/RELIANCE/prices?limit=5"
curl -s -H "X-API-Key: $API_KEY" "$BASE/instruments/RELIANCE/earnings"
```

Then set `BACKEND_URL` on the Vercel project and run the browser E2E
(login → dashboard → stock chart and research → agent run → chat).

## Free-tier caveats (accepted)

- **Cold start** ~1 min (first request after
  sleep is slow; the frontend proxy budget is 300 s).
- **No shell access**; debug via Render logs (dashboard → Logs).
- **Restarts can happen anytime**: agent runs in flight are marked failed by
  the startup sweep; users simply re-run.

## Credential rotation checklist (before/at go-live)

1. Supabase **DB password** (→ new `DATABASE_URL`), ideally a least-privilege
   role for the app (SELECT/INSERT/UPDATE/DELETE on app tables only).
2. `API_KEY` — generate a fresh long random value; it is admin-equivalent.
3. `GOOGLE_AI_STUDIO_API_KEY`, `OPENAI_API_KEY`, `NEWSAPI_KEY`.
4. `HF_TOKEN` — fine-grained, **read-only on the inference Space** only.
5. The Render **API key** used for deployment automation.
