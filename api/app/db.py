"""Database access.

The API connects to Supabase Postgres with the server connection string, which would
normally bypass Row Level Security. To keep RLS as the single source of truth for
permissions, every user request runs inside a transaction that switches to the
`authenticated` role and sets the same JWT claims Supabase sets for its own APIs.
RLS policies that use auth.uid() therefore behave exactly as they do from the browser.
"""

import json
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import get_settings

_pool: ConnectionPool | None = None


def open_pool() -> None:
    global _pool
    settings = get_settings()
    if not settings.database_url or _pool is not None:
        return
    _pool = ConnectionPool(
        settings.database_url,
        min_size=1,
        max_size=5,
        # Supabase's transaction pooler does not support prepared statements.
        kwargs={"prepare_threshold": None, "row_factory": dict_row},
        open=True,
    )


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def _transaction() -> Iterator[Connection[dict[str, Any]]]:
    if _pool is None:
        raise RuntimeError("Database is not configured (DATABASE_URL is empty)")
    with _pool.connection() as conn, conn.transaction():
        yield conn


@contextmanager
def user_tx(claims: dict[str, Any]) -> Iterator[Connection[dict[str, Any]]]:
    """Run queries as the signed-in user, with RLS applied."""
    with _transaction() as conn:
        conn.execute("set local role authenticated")
        conn.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
        yield conn


@contextmanager
def anon_tx() -> Iterator[Connection[dict[str, Any]]]:
    """Run queries as an anonymous visitor, with RLS applied."""
    with _transaction() as conn:
        conn.execute("set local role anon")
        yield conn
