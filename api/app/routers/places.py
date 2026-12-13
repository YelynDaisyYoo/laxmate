"""Training places from the road-address search (행정안전부 도로명주소 API).

Only addresses the server itself found are saved. The place name is the team's own label
(e.g. "외대 대운동장"); the address under it always comes from the address service.
"""

import logging
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.db import user_tx
from app.errors import db_errors
from app.services import juso
from app.services.http import ExternalServiceError, GetJson, get_json
from app.services.maplink import with_map_url

log = logging.getLogger(__name__)
router = APIRouter(prefix="/places", tags=["places"])
User = Annotated[CurrentUser, Depends(get_current_user)]

PLACE_COLUMNS = """id, team_id, owner_id, name, road_address, jibun_address, zip_code,
                   bd_mgt_sn, lat, lng, created_at"""


def get_http() -> GetJson:
    return get_json


Http = Annotated[GetJson, Depends(get_http)]


def _search_key() -> str:
    key = get_settings().juso_search_key
    if not key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="주소 검색을 쓸 수 없어요")
    return key


def _search(q: str, http: GetJson) -> list[juso.PlaceCandidate]:
    try:
        return juso.search_places(q, http, _search_key())
    except juso.JusoError as exc:
        if exc.is_key_problem:
            log.error("juso search key rejected: %s", exc)
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE, detail="주소 검색을 쓸 수 없어요"
            ) from exc
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="검색어를 바꿔 보세요. 도로명과 건물번호(예: 외대로 81)로 찾으면 정확해요",
        ) from exc
    except ExternalServiceError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            detail="주소 검색이 응답하지 않아요. 잠시 후 다시 시도해 주세요",
        ) from exc


def _coordinates(place: juso.PlaceCandidate, http: GetJson) -> tuple[float | None, float | None]:
    """Coordinates are a bonus: without the key or on failure the place is still saved."""
    key = get_settings().juso_coord_key
    if not key:
        return None, None
    try:
        found = juso.coordinates(place, http, key)
    except (juso.JusoError, ExternalServiceError) as exc:
        log.warning("juso coordinates unavailable: %s", exc)
        return None, None
    return found if found else (None, None)


@router.get("/search")
def search(
    user: User, http: Http, q: Annotated[str, Query(min_length=2, max_length=80)]
) -> list[dict[str, Any]]:
    return [c.public() for c in _search(q, http)]


class PlaceIn(BaseModel):
    query: str = Field(min_length=2, max_length=80)  # 검색할 때 쓴 말
    bd_mgt_sn: str | None = Field(default=None, pattern=r"^[0-9]{10,30}$")
    road_address: str = Field(min_length=5, max_length=120)
    name: str | None = Field(default=None, max_length=30)  # 팀이 부르는 이름(선택)
    team_id: UUID | None = None


@router.post("", status_code=status.HTTP_201_CREATED)
def save_place(body: PlaceIn, user: User, http: Http) -> dict[str, Any]:
    chosen = juso.pick(_search(body.query, http), body.bd_mgt_sn, body.road_address)
    if chosen is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="검색 결과에서 고른 주소만 저장할 수 있어요",
        )
    lat, lng = _coordinates(chosen, http)
    name = (body.name or "").strip() or chosen.name
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            f"""insert into places (team_id, owner_id, name, road_address, jibun_address,
                                    zip_code, bd_mgt_sn, lat, lng)
                values (%s, case when %s::uuid is null then auth.uid() end,
                        %s, %s, %s, %s, %s, %s, %s)
                returning {PLACE_COLUMNS}""",
            (
                body.team_id,
                body.team_id,
                name,
                chosen.road_address,
                chosen.jibun_address,
                chosen.zip_code,
                chosen.bd_mgt_sn,
                lat,
                lng,
            ),
        ).fetchone()
    return with_map_url(row)


class PlaceRename(BaseModel):
    name: str = Field(min_length=1, max_length=30)


@router.patch("/{place_id}")
def rename_place(place_id: UUID, body: PlaceRename, user: User) -> dict[str, Any]:
    """Only the label changes. A different address means saving a new place."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            f"update places set name = %s where id = %s returning {PLACE_COLUMNS}",
            (body.name.strip(), place_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="고칠 수 없는 장소예요")
    return with_map_url(row)


@router.get("")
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


@router.delete("/{place_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_place(place_id: UUID, user: User) -> None:
    with db_errors(), user_tx(user.claims) as conn:
        if (
            conn.execute("delete from places where id = %s returning id", (place_id,)).fetchone()
            is None
        ):
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="지울 수 없는 장소예요")
