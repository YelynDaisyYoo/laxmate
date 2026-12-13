"""Training places from Kakao Local search. Only places the server itself found are saved."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.db import user_tx
from app.errors import db_errors
from app.services import kakao
from app.services.http import ExternalServiceError, GetJson, get_json

router = APIRouter(prefix="/places", tags=["places"])
User = Annotated[CurrentUser, Depends(get_current_user)]


def get_http() -> GetJson:
    return get_json


Http = Annotated[GetJson, Depends(get_http)]


def _key() -> str:
    key = get_settings().kakao_rest_key
    if not key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="장소 검색을 쓸 수 없어요")
    return key


def _search(q: str, http: GetJson) -> list[kakao.PlaceCandidate]:
    try:
        return kakao.search_places(q, http, _key())
    except ExternalServiceError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            detail="카카오 검색이 응답하지 않아요. 잠시 후 다시 시도해 주세요",
        ) from exc


@router.get("/search")
def search(
    user: User, http: Http, q: Annotated[str, Query(min_length=2, max_length=80)]
) -> list[dict[str, Any]]:
    return [c.__dict__ for c in _search(q, http)]


class PlaceIn(BaseModel):
    query: str = Field(min_length=2, max_length=80)  # 검색할 때 쓴 말
    kakao_place_id: str | None = Field(default=None, max_length=20)
    road_address: str = Field(min_length=5, max_length=120)
    name: str | None = Field(default=None, max_length=30)  # 지도에 표시할 이름(선택)
    team_id: UUID | None = None


@router.post("", status_code=status.HTTP_201_CREATED)
def save_place(body: PlaceIn, user: User, http: Http) -> dict[str, Any]:
    chosen = kakao.pick(_search(body.query, http), body.kakao_place_id, body.road_address)
    if chosen is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="검색 결과에서 고른 장소만 저장할 수 있어요",
        )
    with db_errors(), user_tx(user.claims) as conn:
        return conn.execute(
            """insert into places (team_id, owner_id, name, road_address, jibun_address,
                                   kakao_place_id, lat, lng)
               values (%s, case when %s::uuid is null then auth.uid() end, %s, %s, %s, %s, %s, %s)
               returning id, team_id, name, road_address, jibun_address,
                         kakao_place_id, lat, lng""",
            (
                body.team_id,
                body.team_id,
                (body.name or chosen.name).strip(),
                chosen.road_address,
                chosen.jibun_address,
                chosen.kakao_place_id,
                chosen.lat,
                chosen.lng,
            ),
        ).fetchone()


@router.get("")
def list_places(user: User, team_id: UUID | None = None) -> list[dict[str, Any]]:
    """Saved places: a team's (for its members) or my own when no team is given."""
    with user_tx(user.claims) as conn:
        if team_id:
            sql = "select * from places where team_id = %s order by name"
            return conn.execute(sql, (team_id,)).fetchall()
        return conn.execute(
            "select * from places where owner_id = auth.uid() order by name"
        ).fetchall()


@router.delete("/{place_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_place(place_id: UUID, user: User) -> None:
    with db_errors(), user_tx(user.claims) as conn:
        if (
            conn.execute("delete from places where id = %s returning id", (place_id,)).fetchone()
            is None
        ):
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="지울 수 없는 장소예요")
