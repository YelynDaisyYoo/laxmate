import pytest

from app.services.http import ExternalServiceError
from app.services.youtube import InvalidYouTubeLink, parse_youtube_url, playlist_items, resolve

VID = "dQw4w9WgXcQ"
PL = "PLx7Q2Mab_cd-EF12gh"


@pytest.mark.parametrize(
    ("url", "kind", "yid", "start"),
    [
        (f"https://www.youtube.com/watch?v={VID}", "video", VID, None),
        (f"https://youtu.be/{VID}?t=95", "video", VID, 95),
        (f"youtu.be/{VID}?t=1m35s", "video", VID, 95),
        (f"https://m.youtube.com/watch?v={VID}&t=1h2m3s", "video", VID, 3723),
        (f"https://www.youtube.com/shorts/{VID}", "video", VID, None),
        (f"https://www.youtube.com/embed/{VID}?start=30", "video", VID, 30),
        (f"https://www.youtube.com/playlist?list={PL}", "playlist", PL, None),
        (f"https://www.youtube.com/watch?list={PL}", "playlist", PL, None),
        # A video inside a playlist link keeps the video
        (f"https://www.youtube.com/watch?v={VID}&list={PL}", "video", VID, None),
    ],
)
def test_parse_accepts_youtube_links(url, kind, yid, start):
    ref = parse_youtube_url(url)
    assert (ref.kind, ref.youtube_id, ref.start_seconds) == (kind, yid, start)


@pytest.mark.parametrize(
    "url",
    [
        "https://vimeo.com/12345",
        "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
        "https://www.youtube.com/watch?v=short",
        "https://www.youtube.com/playlist?list=bad",
        "javascript:alert(1)",
        "",
    ],
)
def test_parse_refuses_other_links(url):
    with pytest.raises(InvalidYouTubeLink):
        parse_youtube_url(url)


def test_embed_and_watch_urls():
    v = parse_youtube_url(f"https://youtu.be/{VID}?t=30")
    assert v.embed_url == f"https://www.youtube-nocookie.com/embed/{VID}?start=30"
    assert v.watch_url.endswith("&t=30s")
    p = parse_youtube_url(f"https://www.youtube.com/playlist?list={PL}")
    assert p.embed_url.endswith(f"videoseries?list={PL}")


def test_resolve_reads_oembed_and_drops_foreign_thumbnails():
    def fake(url, params, headers):
        return {"title": "12/10 훈련", "thumbnail_url": "https://evil.example/x.jpg"}

    info = resolve(parse_youtube_url(f"https://youtu.be/{VID}"), fake)
    assert info.title == "12/10 훈련"
    assert info.thumbnail_url is None


def test_resolve_turns_private_videos_away():
    def fake(url, params, headers):
        raise ExternalServiceError("HTTP 401", 401)

    with pytest.raises(InvalidYouTubeLink, match="비공개"):
        resolve(parse_youtube_url(f"https://youtu.be/{VID}"), fake)


def test_resolve_counts_playlist_items_with_key():
    def fake(url, params, headers):
        if "oembed" in url:
            return {"title": "훈련", "thumbnail_url": "https://i.ytimg.com/vi/x/hq.jpg"}
        assert params["key"] == "k"
        return {"items": [], "pageInfo": {"totalResults": 8}}

    info = resolve(parse_youtube_url(f"https://www.youtube.com/playlist?list={PL}"), fake, "k")
    assert info.item_count == 8
    assert info.thumbnail_url == "https://i.ytimg.com/vi/x/hq.jpg"


def test_playlist_items_skips_bad_entries():
    def fake(url, params, headers):
        return {
            "items": [
                {"snippet": {"title": "1", "position": 0, "resourceId": {"videoId": VID}}},
                {"snippet": {"title": "deleted", "position": 1, "resourceId": {}}},
            ],
            "pageInfo": {"totalResults": 2},
        }

    page = playlist_items(PL, fake, "k")
    assert [i.video_id for i in page.items] == [VID]
    assert page.total == 2


def test_durations_parse_iso_lengths():
    from app.services.youtube import durations, parse_duration

    assert parse_duration("PT6M40S") == 400
    assert parse_duration("PT1H2M") == 3720
    assert parse_duration("P1DT1S") == 86401
    assert parse_duration("P0D") == 0
    assert parse_duration("bad") is None

    def fake(url, params, headers):
        assert "videos" in url and params["part"] == "contentDetails"
        return {"items": [{"id": VID, "contentDetails": {"duration": "PT3M12S"}}, {"id": 5}]}

    assert durations([VID, "bad id!"], fake, "k") == {VID: 192}
    assert durations([VID], fake, "") == {}


def test_resolve_reads_video_length_with_key():
    def fake(url, params, headers):
        if "oembed" in url:
            return {"title": "훈련", "thumbnail_url": "https://i.ytimg.com/vi/x/hq.jpg"}
        return {"items": [{"id": VID, "contentDetails": {"duration": "PT14M5S"}}]}

    info = resolve(parse_youtube_url(f"https://youtu.be/{VID}"), fake, "k")
    assert info.duration_seconds == 845
