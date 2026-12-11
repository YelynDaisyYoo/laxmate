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

## How auth works

1. The frontend signs in with Supabase Auth and sends `Authorization: Bearer <access token>`.
2. `app/auth.py` verifies the token: asymmetric keys through the project's JWKS endpoint,
   or the legacy HS256 secret if the project still uses one.
3. `app/db.py` opens a transaction, switches to the `authenticated` role and sets
   `request.jwt.claims`, so existing RLS policies (`auth.uid()`) apply unchanged.
