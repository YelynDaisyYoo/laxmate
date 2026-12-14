"""Turn database refusals into HTTP answers the app can show as they are.

The database is the source of truth for rules (RLS, checks, the team functions in 0004).
Their messages are written as `code: 한국어 문장`; the Korean part goes to the user.
"""

from collections.abc import Iterator
from contextlib import contextmanager

import psycopg
from fastapi import HTTPException, status

_BY_SQLSTATE = {
    "42501": status.HTTP_403_FORBIDDEN,  # RLS or a function's own permission check
    "23505": status.HTTP_409_CONFLICT,  # unique (e.g. jersey taken, team name taken)
    "23503": status.HTTP_422_UNPROCESSABLE_CONTENT,  # points at something that does not exist
    "23514": status.HTTP_422_UNPROCESSABLE_CONTENT,  # check constraint
    "22P02": status.HTTP_422_UNPROCESSABLE_CONTENT,  # bad uuid / enum text
    "P0001": status.HTTP_400_BAD_REQUEST,  # raise exception in our functions
    "P0002": status.HTTP_404_NOT_FOUND,  # our functions: the row is not there
    "22023": status.HTTP_422_UNPROCESSABLE_CONTENT,  # our functions: bad argument
}

_FRIENDLY = {
    "team_members_jersey_unique": "이 팀에서 이미 쓰는 등번호예요",
    "teams_name_key": "같은 이름의 팀이 이미 있어요",
    "training_videos_owner_id_kind_youtube_id_key": "이미 추가한 영상이에요",
    "forbidden": "권한이 없어요",
}


def _message(exc: psycopg.Error) -> str:
    diag = exc.diag
    constraint = diag.constraint_name or ""
    if constraint in _FRIENDLY:
        return _FRIENDLY[constraint]
    primary = diag.message_primary or ""
    if ":" in primary:
        return primary.split(":", 1)[1].strip()
    if exc.sqlstate == "42501":
        return _FRIENDLY["forbidden"]
    if exc.sqlstate in ("23514", "22P02", "23503"):
        return "입력값을 다시 확인해 주세요"
    return primary or "요청을 처리하지 못했어요"


@contextmanager
def db_errors() -> Iterator[None]:
    try:
        yield
    except psycopg.Error as exc:
        code = _BY_SQLSTATE.get(exc.sqlstate or "")
        if (exc.diag.message_primary or "").startswith("too_many_attempts"):
            code = status.HTTP_429_TOO_MANY_REQUESTS
        if code is None:
            raise
        raise HTTPException(code, detail=_message(exc)) from exc


def not_found(what: str = "항목") -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, detail=f"{what}을(를) 찾을 수 없어요")
