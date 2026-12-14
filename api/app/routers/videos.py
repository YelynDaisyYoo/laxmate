"""Training videos as YouTube links (optional feature). Files are never uploaded."""

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.db import user_tx
from app.errors import db_errors, not_found
from app.routers.places import Http
from app.services import youtube
from app.services.http import ExternalServiceError

router = APIRouter(prefix="/videos", tags=["videos"])
User = Annotated[CurrentUser, Depends(get_current_user)]

# Uploader is shown as "본명 #등번호" of the video's team, or the plain name when there is none.
SELECT = """
select v.id, v.kind, v.youtube_id, v.title, v.thumbnail_url, v.start_seconds, v.item_count,
       v.duration_seconds,
       v.recorded_on, v.team_id, v.schedule_id, v.log_id, v.visibility, v.memo, v.created_at,
       v.owner_id, (v.owner_id = auth.uid()) as is_mine,
       (v.owner_id = auth.uid() or (v.team_id is not null and is_team_admin(v.team_id)))
         as can_edit,
       coalesce(r.display_name, p.name) as uploader_display_name,
       s.title as schedule_title, s.start_at as schedule_start_at
from training_videos v
left join team_roster r on r.team_id = v.team_id and r.user_id = v.owner_id
left join profiles p on p.id = v.owner_id
left join schedules s on s.id = v.schedule_id
"""


class LinkIn(BaseModel):
    url: str = Field(min_length=8, max_length=300)


class VideoIn(LinkIn):
    title: str | None = Field(default=None, min_length=1, max_length=80)
    recorded_on: date
    team_id: UUID | None = None
    schedule_id: UUID | None = None
    log_id: UUID | None = None
    visibility: Literal["team", "private"] = "team"
    memo: str | None = Field(default=None, max_length=200)


class VideoPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=80)
    recorded_on: date | None = None
    schedule_id: UUID | None = None
    visibility: Literal["team", "private"] | None = None
    memo: str | None = Field(default=None, max_length=200)


Kind = Literal["video", "playlist"]
Visibility = Literal["team", "private"]


class ResolveOut(BaseModel):
    kind: Kind
    youtube_id: str
    start_seconds: int | None
    title: str
    thumbnail_url: str | None
    item_count: int | None
    duration_seconds: int | None = None
    embed_url: str


class VideoOut(BaseModel):
    id: UUID
    kind: Kind
    youtube_id: str
    title: str
    thumbnail_url: str | None
    start_seconds: int | None
    item_count: int | None
    duration_seconds: int | None = None
    recorded_on: date
    team_id: UUID | None
    schedule_id: UUID | None
    log_id: UUID | None
    visibility: Visibility
    memo: str | None
    created_at: datetime
    owner_id: UUID
    is_mine: bool
    can_edit: bool = False  # uploader or a team admin: may edit or remove it from the list
    uploader_display_name: str | None
    schedule_title: str | None
    schedule_start_at: datetime | None
    embed_url: str
    watch_url: str


class PlaylistItemOut(BaseModel):
    video_id: str
    title: str
    position: int
    thumbnail_url: str | None
    duration_seconds: int | None = None


class VideoDetail(VideoOut):
    # null without a YouTube API key or when YouTube fails; the player still works
    items: list[PlaylistItemOut] | None


def _resolve(url: str, http: Any) -> youtube.VideoInfo:
    try:
        ref = youtube.parse_youtube_url(url)
        return youtube.resolve(ref, http, get_settings().youtube_api_key)
    except youtube.InvalidYouTubeLink as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    except ExternalServiceError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            detail="유튜브에서 영상을 확인하지 못했어요. 잠시 후 다시 시도해 주세요",
        ) from exc


def _with_links(row: dict[str, Any]) -> dict[str, Any]:
    ref = youtube.YouTubeRef(row["kind"], row["youtube_id"], row.get("start_seconds"))
    return {**row, "embed_url": ref.embed_url, "watch_url": ref.watch_url}


@router.post("/resolve", response_model=ResolveOut)
def resolve_link(body: LinkIn, user: User, http: Http) -> dict[str, Any]:
    """Preview before saving: kind, title, thumbnail, playlist size."""
    info = _resolve(body.url, http)
    return {
        "kind": info.ref.kind,
        "youtube_id": info.ref.youtube_id,
        "start_seconds": info.ref.start_seconds,
        "title": info.title,
        "thumbnail_url": info.thumbnail_url,
        "item_count": info.item_count,
        "duration_seconds": info.duration_seconds,
        "embed_url": info.ref.embed_url,
    }


@router.post("", status_code=status.HTTP_201_CREATED, response_model=VideoOut)
def add_video(body: VideoIn, user: User, http: Http) -> dict[str, Any]:
    # The server checks the link again; the client's preview is never trusted.
    info = _resolve(body.url, http)
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            """insert into training_videos (owner_id, team_id, kind, youtube_id, title,
                 thumbnail_url, start_seconds, item_count, duration_seconds, recorded_on,
                 schedule_id, log_id, visibility, memo)
               values (auth.uid(), %s, %s::video_kind, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                       %s::video_visibility, %s)
               returning id""",
            (
                body.team_id,
                info.ref.kind,
                info.ref.youtube_id,
                body.title or info.title,
                info.thumbnail_url,
                info.ref.start_seconds,
                info.item_count,
                info.duration_seconds,
                body.recorded_on,
                body.schedule_id,
                body.log_id,
                "private" if body.team_id is None else body.visibility,
                body.memo,
            ),
        ).fetchone()
        return _with_links(conn.execute(f"{SELECT} where v.id = %s", (row["id"],)).fetchone())


@router.get("", response_model=list[VideoOut])
def list_videos(
    user: User,
    team_id: UUID | None = None,
    scope: Literal["all", "team", "mine"] = "all",
    kind: Literal["video", "playlist"] | None = None,
    schedule_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, Any]]:
    """Newest training day first. RLS already hides what I may not see."""
    where, params = ["true"], {"limit": limit, "offset": offset}
    if team_id:
        where.append("v.team_id = %(team)s")
        params["team"] = team_id
    if scope == "team":
        where.append("v.visibility = 'team'")
    elif scope == "mine":
        where.append("v.owner_id = auth.uid()")
    if kind:
        where.append("v.kind = %(kind)s::video_kind")
        params["kind"] = kind
    if schedule_id:
        where.append("v.schedule_id = %(schedule)s")
        params["schedule"] = schedule_id
    with user_tx(user.claims) as conn:
        rows = conn.execute(
            f"{SELECT} where {' and '.join(where)} "
            "order by v.recorded_on desc, v.created_at desc limit %(limit)s offset %(offset)s",
            params,
        ).fetchall()
    return [_with_links(r) for r in rows]


@router.get("/{video_id}", response_model=VideoDetail)
def read_video(video_id: UUID, user: User, http: Http) -> dict[str, Any]:
    """One video. For playlists the items come from the YouTube Data API when a key is set;
    without it (or if YouTube fails) `items` is null and the player alone is shown."""
    with user_tx(user.claims) as conn:
        row = conn.execute(f"{SELECT} where v.id = %s", (video_id,)).fetchone()
    if row is None:
        raise not_found("영상")
    out = _with_links(row)
    out["items"] = None
    key = get_settings().youtube_api_key
    if row["kind"] == "playlist" and key:
        try:
            page = youtube.playlist_items(row["youtube_id"], http, key)
            lengths = youtube.durations([i.video_id for i in page.items], http, key)
            out["items"] = [
                {**i.__dict__, "duration_seconds": lengths.get(i.video_id)} for i in page.items
            ]
        except ExternalServiceError:
            out["items"] = None
    elif row["kind"] == "video" and key and row["duration_seconds"] is None:
        # Videos added before lengths were kept: look it up once and remember it.
        try:
            sec = youtube.durations([row["youtube_id"]], http, key).get(row["youtube_id"])
        except ExternalServiceError:
            sec = None
        if sec is not None:
            out["duration_seconds"] = sec
            with user_tx(user.claims) as conn:
                conn.execute(
                    """update training_videos set duration_seconds = %s
                       where id = %s and duration_seconds is null""",
                    (sec, video_id),
                )
    return out


@router.patch("/{video_id}", response_model=VideoOut)
def update_video(video_id: UUID, body: VideoPatch, user: User) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="바꿀 내용이 없어요")
    sets = ", ".join(
        f"{k} = %({k})s::video_visibility" if k == "visibility" else f"{k} = %({k})s"
        for k in changes
    )
    with db_errors(), user_tx(user.claims) as conn:
        done = conn.execute(
            f"update training_videos set {sets} where id = %(id)s returning id",
            {**changes, "id": video_id},
        ).fetchone()
        if done is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="올린 사람과 운영진만 고칠 수 있어요"
            )
        return _with_links(conn.execute(f"{SELECT} where v.id = %s", (video_id,)).fetchone())


@router.delete("/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_video(video_id: UUID, user: User) -> None:
    with db_errors(), user_tx(user.claims) as conn:
        sql = "delete from training_videos where id = %s returning id"
        if conn.execute(sql, (video_id,)).fetchone() is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="올린 사람과 운영진만 지울 수 있어요"
            )
