# LaxMate API

FastAPI backend for LaxMate v2. Verifies Supabase access tokens and talks to Supabase Postgres
with Row Level Security applied per request.

## Run locally

Requires [uv](https://docs.astral.sh/uv/).

```bash
cd api
cp .env.example .env        # fill in SUPABASE_URL and DATABASE_URL
uv sync                     # creates .venv and uv.lock
uv run pytest               # tests
uv run uvicorn app.main:app --reload
```

Open http://localhost:8000/docs for the interactive API docs.

## Endpoints (step 1)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | none | liveness check for Cloud Run |
| GET | `/me` | bearer | who the token belongs to |
| GET | `/drills` | bearer | first DB read through RLS |
| POST | `/sessions/generate` | bearer | build a session from conditions (rules, then optional LLM refinement) |

## How auth works

1. The frontend signs in with Supabase Auth and sends `Authorization: Bearer <access token>`.
2. `app/auth.py` verifies the token: asymmetric keys through the project's JWKS endpoint,
   or the legacy HS256 secret if the project still uses one.
3. `app/db.py` opens a transaction, switches to the `authenticated` role and sets
   `request.jwt.claims`, so existing RLS policies (`auth.uid()`) apply unchanged.

## Session engine

`app/engine/` is the v1 TypeScript engine ported to Python: rule filter, time allocation,
partial regeneration and alternatives. `tests/test_v1_parity.py` checks that it returns
exactly what the v1 engine returned for 18 recorded cases (same seeds, same drills).

`app/llm/` asks Claude to reorder the main phase and add coaching points. An answer is
used only if it passes validation (known drills, right phase, no duplicates, phase totals);
otherwise the rule-based session is returned. With no `ANTHROPIC_API_KEY` the API runs in
rule-only mode.
