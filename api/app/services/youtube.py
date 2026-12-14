"""YouTube links for training videos.

Only YouTube IDs are stored, never video files. Unlisted videos and playlists work with a
link; private videos cannot be played by teammates, so `resolve` turns them away.
"""

import re
import urllib.parse
from dataclasses import dataclass
from typing import Literal

from app.services.http import ExternalServiceError, GetJson

VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
PLAYLIST_ID = re.compile(r"^[A-Za-z0-9_-]{13,64}$")
HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}

OEMBED_URL = "https://www.youtube.com/oembed"
PLAYLIST_ITEMS_URL = "https://www.googleapis.com/youtube/v3/playlistItems"
VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
ISO_DURATION = re.compile(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$")
THUMB_PREFIXES = (
    "https://i.ytimg.com/",
    "https://i1.ytimg.com/",
    "https://i2.ytimg.com/",
    "https://i3.ytimg.com/",
    "https://i4.ytimg.com/",
    "https://i9.ytimg.com/",
)


class InvalidYouTubeLink(ValueError):
    pass


@dataclass(frozen=True)
class YouTubeRef:
    kind: Literal["video", "playlist"]
    youtube_id: str
    start_seconds: int | None = None

    @property
    def watch_url(self) -> str:
        if self.kind == "playlist":
            return f"https://www.youtube.com/playlist?list={self.youtube_id}"
        t = f"&t={self.start_seconds}s" if self.start_seconds else ""
        return f"https://www.youtube.com/watch?v={self.youtube_id}{t}"

    @property
    def embed_url(self) -> str:
        if self.kind == "playlist":
            return f"https://www.youtube-nocookie.com/embed/videoseries?list={self.youtube_id}"
        s = f"?start={self.start_seconds}" if self.start_seconds else ""
        return f"https://www.youtube-nocookie.com/embed/{self.youtube_id}{s}"


@dataclass(frozen=True)
class VideoInfo:
    ref: YouTubeRef
    title: str
    thumbnail_url: str | None
    item_count: int | None = None
    duration_seconds: int | None = None


def _parse_time(raw: str | None) -> int | None:
    """`t=95`, `t=95s`, `t=1m35s`, `t=1h2m3s` -> seconds."""
    if not raw:
        return None
    if raw.isdigit():
        return int(raw)
    m = re.fullmatch(r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?", raw)
    if not m or not any(m.groups()):
        return None
    h, mi, s = (int(g) if g else 0 for g in m.groups())
    return h * 3600 + mi * 60 + s


def parse_youtube_url(url: str) -> YouTubeRef:
    """Accepts watch, youtu.be, shorts, embed and playlist links. Anything else is refused."""
    raw = url.strip()
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    parts = urllib.parse.urlsplit(raw)
    host = (parts.hostname or "").lower()
    if host not in HOSTS:
        raise InvalidYouTubeLink("유튜브 링크만 추가할 수 있어요")
    query = urllib.parse.parse_qs(parts.query)
    start = _parse_time((query.get("t") or query.get("start") or [None])[0])
    path = [p for p in parts.path.split("/") if p]

    video_id: str | None = None
    if host == "youtu.be":
        video_id = path[0] if path else None
    elif path[:1] in (["shorts"], ["embed"], ["live"]) and len(path) >= 2:
        video_id = path[1]
    elif path[:1] == ["watch"] or not path:
        video_id = (query.get("v") or [None])[0]

    playlist_id = (query.get("list") or [None])[0]
    if path[:1] == ["playlist"] or (playlist_id and not video_id):
        if playlist_id and PLAYLIST_ID.match(playlist_id):
            return YouTubeRef("playlist", playlist_id)
        raise InvalidYouTubeLink("재생목록 링크를 다시 확인해 주세요")
    if video_id and VIDEO_ID.match(video_id):
        return YouTubeRef("video", video_id, start)
    raise InvalidYouTubeLink("영상 링크를 다시 확인해 주세요")


def resolve(ref: YouTubeRef, get_json: GetJson, api_key: str = "") -> VideoInfo:
    """Checks the link with oEmbed (works for public and unlisted, fails for private).

    For playlists the item count comes from the Data API when a key is set.
    """
    try:
        data = get_json(OEMBED_URL, {"url": ref.watch_url, "format": "json"}, {})
    except ExternalServiceError as exc:
        if exc.status in (401, 403, 404):
            raise InvalidYouTubeLink(
                "비공개이거나 삭제된 영상이에요. 미등록(일부 공개)으로 바꾼 뒤 다시 추가해 주세요"
            ) from exc
        raise
    title = str(data.get("title") or "").strip()[:80] or "제목 없는 영상"
    thumb = data.get("thumbnail_url")
    if not (isinstance(thumb, str) and thumb.startswith(THUMB_PREFIXES)):
        thumb = None
    count = None
    seconds = None
    if ref.kind == "playlist" and api_key:
        try:
            items = playlist_items(ref.youtube_id, get_json, api_key, limit=1)
            count = items.total
        except ExternalServiceError:
            count = None
    elif api_key:
        try:
            seconds = durations([ref.youtube_id], get_json, api_key).get(ref.youtube_id)
        except ExternalServiceError:
            seconds = None
    return VideoInfo(ref, title, thumb, count, seconds)


def parse_duration(raw: str) -> int | None:
    """ISO 8601 durations as YouTube writes them ("PT6M40S", "PT1H2M", "P1DT2H") → seconds."""
    m = ISO_DURATION.match(raw or "")
    if not m or not any(m.groups()):
        return None
    d, h, mi, s = (int(x) if x else 0 for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


def durations(video_ids: list[str], get_json: GetJson, api_key: str) -> dict[str, int]:
    """Lengths of up to 50 videos in one Data API call (videos.list, contentDetails)."""
    ids = [v for v in video_ids if VIDEO_ID.match(v)][:50]
    if not ids or not api_key:
        return {}
    data = get_json(VIDEOS_URL, {"part": "contentDetails", "id": ",".join(ids), "key": api_key}, {})
    out: dict[str, int] = {}
    for raw in data.get("items", []):
        vid = raw.get("id")
        sec = parse_duration(str((raw.get("contentDetails") or {}).get("duration") or ""))
        if isinstance(vid, str) and sec is not None:
            out[vid] = sec
    return out


@dataclass(frozen=True)
class PlaylistItem:
    video_id: str
    title: str
    position: int
    thumbnail_url: str | None
    duration_seconds: int | None = None


@dataclass(frozen=True)
class PlaylistPage:
    items: list[PlaylistItem]
    total: int | None


def playlist_items(
    playlist_id: str, get_json: GetJson, api_key: str, limit: int = 50
) -> PlaylistPage:
    if not api_key:
        raise ExternalServiceError("YouTube API key is not configured")
    data = get_json(
        PLAYLIST_ITEMS_URL,
        {
            "part": "snippet",
            "playlistId": playlist_id,
            "maxResults": str(min(limit, 50)),
            "key": api_key,
        },
        {},
    )
    items: list[PlaylistItem] = []
    for raw in data.get("items", []):
        sn = raw.get("snippet") or {}
        vid = (sn.get("resourceId") or {}).get("videoId")
        if not (isinstance(vid, str) and VIDEO_ID.match(vid)):
            continue
        thumb = ((sn.get("thumbnails") or {}).get("medium") or {}).get("url")
        items.append(
            PlaylistItem(
                vid,
                str(sn.get("title") or "")[:120],
                int(sn.get("position") or len(items)),
                thumb if isinstance(thumb, str) and thumb.startswith(THUMB_PREFIXES) else None,
            )
        )
    total = (data.get("pageInfo") or {}).get("totalResults")
    return PlaylistPage(items, int(total) if isinstance(total, int) else None)
