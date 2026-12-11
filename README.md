<p align="center"><img src="brand/laxmate-logo-slogan-light.png" alt="LaxMate — Your passion deserves proper training." width="520"></p>

# LaxMate

Training planner for lacrosse Sixes players and teams: design a session from drills, run it on
the field, log it, and get feedback that shapes the next session.

## Repository layout

| Path | What |
| --- | --- |
| `api/` | Python FastAPI backend, deployed to Google Cloud Run |
| `web/` | Next.js frontend (moved in during step 3) |
| `docs/` | setup guides and design notes |
| `brand/` | logo kit: wordmarks (light, dark, transparent) and app icons |
| `.github/workflows/` | CI (lint, tests) and Cloud Run deployment |

## Architecture

```
Browser (Next.js) ──Supabase Auth──▶ access token
       │
       └── Bearer token ──▶ FastAPI on Cloud Run ──RLS──▶ Supabase Postgres
                                     │
                                     └──▶ Claude API (session generation, feedback)
```

Data pipeline (planned): Postgres → BigQuery → dbt models → dashboard.
