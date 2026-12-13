"""Training places, stored the way Kakao's Local API terms allow.

Saved: the team's own label, the Kakao place id and the words the user searched with.
Not saved: anything Kakao returned (address, coordinates, Kakao's place name). Screens that
need the address call `GET /places/{id}/live`, which searches Kakao again every time.
"""

import logging
from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.db import user_tx
from app.errors import db_errors, not_found
from app.services import kakao
from app.services.http import ExternalServiceError, GetJson, get_json
from app.services.maplink import with_map_url

log = logging.getLogger(__name__)
router = APIRouter(prefix="/places", tags=["places"])
User = Annotated[CurrentUser, Depends(get_current_user)]


class PlaceOut(BaseModel):
    id: UUID
    team_id: UUID | None
    owner_id: UUID | None
    name: str
    kakao_place_id: str | None
    search_query: str | None
    created_at: datetime
    map_url: str | None = None


class LivePlaceOut(BaseModel):
    """Kakao's answer right now. Show it; never store or cache it."""

    kakao_place_id: str
    place_name: str
    road_address: str | None
    address: str | None
    category: str | None
    lat: float
    lng: float
    map_url: str


class LiveLookupOut(BaseModel):
    found: bool
    map_url: str | None = None
    kakao_place_id: str | None = None
    place_name: str | None = None
    road_address: str | None = None
    address: str | None = None
    category: str | None = None
    lat: float | None = None
    lng: float | None = None


PLACE_COLUMNS = "id, team_id, owner_id, name, kakao_place_id, search_query, created_at"
NO_STORE = {"Cache-Control": "no-store"}  # live Kakao answers are never cached


def get_http() -> GetJson:
    return get_json


Http = Annotated[GetJson, Depends(get_http)]


def _key() -> str:
    key = get_settings().kakao_rest_key
    if not key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="장소 검색을 쓸 수 없어요")
    return key


def _kakao_failed(exc: ExternalServiceError) -> HTTPException:
    if exc.status in (401, 403):
        log.error("kakao rest key rejected: %s", exc)
        return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="장소 검색을 쓸 수 없어요")
    if exc.status == 429:
        return HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, detail="검색이 많아요. 잠시 후 다시 시도해 주세요"
        )
    return HTTPException(
        status.HTTP_502_BAD_GATEWAY,
        detail="카카오 검색이 응답하지 않아요. 잠시 후 다시 시도해 주세요",
    )


@router.get("/search", response_model=list[LivePlaceOut])
def search(user: User, http: Http, q: Annotated[str, Query(min_length=2, max_length=80)]) -> Any:
    """Live results for the picker. Shown to the user only; nothing here is saved."""
    try:
        results = kakao.search(q, http, _key())
    except ExternalServiceError as exc:
        raise _kakao_failed(exc) from exc
    return JSONResponse([r.public() for r in results], headers=NO_STORE)


class PlaceIn(BaseModel):
    query: str = Field(min_length=2, max_length=80)  # 사용자가 입력한 검색어
    kakao_place_id: str = Field(pattern=r"^[0-9]{1,20}$")
    name: str = Field(min_length=1, max_length=30)  # 팀이 직접 적는 이름
    team_id: UUID | None = None


@router.post("", status_code=status.HTTP_201_CREATED, response_model=PlaceOut)
def save_place(body: PlaceIn, user: User, http: Http) -> dict[str, Any]:
    """Saves only the id, the user's words and the team's label, after checking the id is real."""
    query = kakao.clean_query(body.query)
    try:
        found = kakao.find(query, body.kakao_place_id, http, _key())
    except ExternalServiceError as exc:
        raise _kakao_failed(exc) from exc
    if found is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="검색 결과에서 고른 장소만 저장할 수 있어요",
        )
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            f"""insert into places (team_id, owner_id, name, kakao_place_id, search_query)
                values (%s, case when %s::uuid is null then auth.uid() end, %s, %s, %s)
                returning {PLACE_COLUMNS}""",
            (body.team_id, body.team_id, body.name.strip(), body.kakao_place_id, query),
        ).fetchone()
    return with_map_url(row)


class PlaceRename(BaseModel):
    name: str = Field(min_length=1, max_length=30)


@router.patch("/{place_id}", response_model=PlaceOut)
def rename_place(place_id: UUID, body: PlaceRename, user: User) -> dict[str, Any]:
    """Only the label changes. Another place means saving a new one."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            f"update places set name = %s where id = %s returning {PLACE_COLUMNS}",
            (body.name.strip(), place_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="고칠 수 없는 장소예요")
    return with_map_url(row)


@router.get("", response_model=list[PlaceOut])
def list_places(user: User, team_id: UUID | None = None) -> list[dict[str, Any]]:
    """Saved places: a team's (for its members) or my own when no team is given."""
    with user_tx(user.claims) as conn:
        if team_id:
            rows = conn.execute(
                f"select {PLACE_COLUMNS} from places where team_id = %s order by name",
                (team_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                f"select {PLACE_COLUMNS} from places where owner_id = auth.uid() order by name"
            ).fetchall()
    return [with_map_url(r) for r in rows]


@router.get("/{place_id}/live", response_model=LiveLookupOut)
def live_place(place_id: UUID, user: User, http: Http) -> Any:
    """Address and coordinates, searched again right now. Not stored, not cached."""
    with user_tx(user.claims) as conn:
        row = conn.execute(
            f"select {PLACE_COLUMNS} from places where id = %s", (place_id,)
        ).fetchone()
    if row is None:
        raise not_found("장소")
    if not row["kakao_place_id"] or not row["search_query"]:
        return JSONResponse({"found": False}, headers=NO_STORE)
    try:
        live = kakao.find(row["search_query"], row["kakao_place_id"], http, _key())
    except ExternalServiceError as exc:
        raise _kakao_failed(exc) from exc
    body: dict[str, Any] = {
        "found": live is not None,
        "map_url": kakao.place_page_url(row["kakao_place_id"]),
    }
    if live:
        body.update(live.public())
    return JSONResponse(body, headers=NO_STORE)


@router.delete("/{place_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_place(place_id: UUID, user: User) -> None:
    with db_errors(), user_tx(user.claims) as conn:
        if (
            conn.execute("delete from places where id = %s returning id", (place_id,)).fetchone()
            is None
        ):
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="지울 수 없는 장소예요")
