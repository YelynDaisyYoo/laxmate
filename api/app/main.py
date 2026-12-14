from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import close_pool, open_pool
from app.routers import admin, drills, health, logs, me, places, schedules, sessions, teams, videos


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    open_pool()
    yield
    close_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="LaxMate API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["*"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.include_router(health.router)
    app.include_router(me.router)
    app.include_router(drills.router)
    app.include_router(sessions.router)
    app.include_router(teams.router)
    app.include_router(places.router)
    app.include_router(schedules.router)
    app.include_router(videos.router)
    app.include_router(logs.router)
    app.include_router(admin.router)
    return app


app = create_app()
