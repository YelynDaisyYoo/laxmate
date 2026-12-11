from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.auth import CurrentUser, get_current_user
from app.db import user_tx

router = APIRouter(prefix="/drills", tags=["drills"])


@router.get("")
def list_drills(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, Any]]:
    """First end-to-end path: browser token -> API -> Postgres (with RLS) -> JSON.

    The response shape is the v1 `drills` table as-is. It becomes a typed model when the
    v2 drill content model lands (step B2).
    """
    with user_tx(user.claims) as conn:
        rows = conn.execute(
            "select * from drills order by name limit %s offset %s", (limit, offset)
        ).fetchall()
    return rows
