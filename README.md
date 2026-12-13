<p align="center"><img src="brand/laxmate-logo-slogan-light.png" alt="LaxMate — Your passion deserves proper training." width="520"></p>

# LaxMate

Training planner for lacrosse Sixes players and teams: design a session from drills, run it on
the field, log it, and get feedback that shapes the next session.

## Repository layout

| Path | What |
| --- | --- |
| `api/` | Python FastAPI backend, deployed to Google Cloud Run |
| `web/` | Next.js frontend, static export for Cloudflare (see docs/frontend.md) |
| `supabase/` | database migrations (`migrations/`) and local permission checks (`tests/`) |
| `docs/` | setup guides and design notes, including [`db-schema.md`](docs/db-schema.md) |
| `brand/` | logo kit: wordmarks (light, dark, transparent) and app icons |
| `.github/workflows/` | CI (lint, tests) and Cloud Run deployment |

## Architecture

```
Browser (Next.js) ──Supabase Auth──▶ access token
       │
       └── Bearer token ──▶ FastAPI on Cloud Run ──RLS──▶ Supabase Postgres
                                     │
                                     ├──▶ Claude API (session generation, feedback)
                                     ├──▶ Kakao Local API (place search; only place ids are stored)
                                     └──▶ YouTube oEmbed / Data API (training video links)
```

Team logos are uploaded straight from the browser to the Supabase Storage bucket `team-logos`
(PNG, JPG or WebP, up to 2 MB, resized to 512×512 WebP before upload). Training videos are never
uploaded: only YouTube IDs are stored.

Data pipeline (planned): Postgres → BigQuery → dbt models → dashboard.
