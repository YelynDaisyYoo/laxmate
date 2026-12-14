"""Integration tests against a real Postgres with every migration and the drill seed.

Run with TEST_DATABASE_URL pointing at a Postgres 16 server you may create databases on, e.g.
  TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres uv run pytest tests/db
Without it these tests are skipped. CI runs them with a Postgres service container.
"""

import os
import pathlib
import uuid
from collections.abc import Iterator

import psycopg
import psycopg.conninfo
import pytest
from fastapi.testclient import TestClient

from tests.conftest import make_token

ROOT = pathlib.Path(__file__).resolve().parents[3]
SUPABASE = ROOT / "supabase"
ADMIN_URL = os.environ.get("TEST_DATABASE_URL", "")
DB_NAME = "laxmate_api_test"

USERS = {
    "yerin": ("00000000-0000-0000-0000-0000000000a1", "유예린", 11),
    "jisu": ("00000000-0000-0000-0000-0000000000a2", "김지수", 7),
    "mina": ("00000000-0000-0000-0000-0000000000a3", "박민아", 1),
    "outsider": ("00000000-0000-0000-0000-0000000000a4", "이서연", 23),
    "guesser": (
        "00000000-0000-0000-0000-0000000000a5",
        "최하늘",
        9,
    ),  # only for the rate-limit test
}
NEWCOMER = "00000000-0000-0000-0000-0000000000a6"  # signed up, no profile yet


def _db_url(name: str) -> str:
    return psycopg.conninfo.make_conninfo(ADMIN_URL, dbname=name)


def _run_file(conn: psycopg.Connection, path: pathlib.Path) -> None:
    conn.execute(path.read_text(encoding="utf-8"))  # several statements, no parameters


@pytest.fixture(scope="session")
def database() -> Iterator[str]:
    if not ADMIN_URL:
        pytest.skip("TEST_DATABASE_URL is not set")
    with psycopg.connect(ADMIN_URL, autocommit=True) as admin:
        admin.execute(f"drop database if exists {DB_NAME} with (force)")
        admin.execute(f"create database {DB_NAME}")
    url = _db_url(DB_NAME)
    with psycopg.connect(url, autocommit=True) as conn:
        _run_file(conn, SUPABASE / "tests" / "local_stub.sql")
        for f in sorted((SUPABASE / "migrations").glob("*.sql")):
            _run_file(conn, f)
        _run_file(conn, SUPABASE / "seed" / "drills_v2.sql")
        _run_file(conn, SUPABASE / "seed" / "drills_ko.sql")
        _run_file(conn, SUPABASE / "seed" / "drill_diagrams.sql")
        for uid, name, jersey in USERS.values():
            conn.execute("insert into auth.users (id) values (%s)", (uid,))
            conn.execute(
                """insert into profiles (id, name, gender, experience, player_role, default_jersey)
                   values (%s, %s, 'women', 'intermediate', 'field', %s)""",
                (uid, name, jersey),
            )
        conn.execute("insert into auth.users (id) values (%s)", (NEWCOMER,))
    yield url


@pytest.fixture
def api(database: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("DATABASE_URL", database)
    monkeypatch.setenv("KAKAO_REST_KEY", "test-kakao")
    monkeypatch.setenv("YOUTUBE_API_KEY", "test-youtube")
    from app.config import get_settings

    get_settings.cache_clear()
    from app.main import create_app
    from app.routers.places import get_http

    app = create_app()
    app.dependency_overrides[get_http] = lambda: fake_http
    with TestClient(app) as c:
        yield c


def auth(who: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(sub=USERS[who][0])}"}


def uid(who: str) -> str:
    return USERS[who][0]


def unique(prefix: str) -> str:
    return f"{prefix}{uuid.uuid4().hex[:6]}"


# ── Fake outside services ──
VID = "dQw4w9WgXcQ"
PL = "PLx7Q2Mab_cd-EF12gh"
PRIVATE = "privateVid1"
KAKAO_ID = "123"


def fake_http(url: str, params: dict[str, str], headers: dict[str, str]) -> object:
    from app.services.http import ExternalServiceError

    if "dapi.kakao.com" in url:
        docs = [
            {
                "id": KAKAO_ID,
                "place_name": "대운동장 인조잔디",
                "road_address_name": "경기 용인시 처인구 모현읍 외대로 81",
                "address_name": "경기 용인시 처인구 모현읍 왕산리 89",
                "x": "127.2650",
                "y": "37.3375",
            }
        ]
        return {"documents": docs, "meta": {"is_end": True}}
    if "oembed" in url:
        if PRIVATE in params["url"]:
            raise ExternalServiceError("HTTP 401", 401)
        return {"title": "12/10 수요 훈련", "thumbnail_url": "https://i.ytimg.com/vi/x/hq.jpg"}
    if "playlistItems" in url:
        return {
            "items": [
                {"snippet": {"title": "워밍업", "position": 0, "resourceId": {"videoId": VID}}}
            ],
            "pageInfo": {"totalResults": 8},
        }
    if "youtube/v3/videos" in url:
        ids = params["id"].split(",")
        return {"items": [{"id": i, "contentDetails": {"duration": "PT6M40S"}} for i in ids]}
    raise AssertionError(url)
