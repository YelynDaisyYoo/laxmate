"""End-to-end flows through the real API and database (RLS, functions, triggers)."""

from datetime import UTC, date, datetime, timedelta

from tests.db.conftest import KAKAO_ID, NEWCOMER, PL, PRIVATE, VID, auth, uid, unique


def make_team(api, who="yerin", approval=False, league="women"):
    r = api.post(
        "/teams",
        json={
            "name": unique("팀"),
            "league": league,
            "affiliation": "school",
            "description": "주 2회 저녁 훈련",
            "region": "경기 용인시",
            "requires_approval": approval,
        },
        headers=auth(who),
    )
    assert r.status_code == 201, r.text
    return r.json()


def join(api, team, who, jersey=None):
    code = team["invite"]["code"]
    return api.post("/invites/join", json={"code": code, "jersey": jersey}, headers=auth(who))


# ── Teams ───────────────────────────────────────────────
def test_create_team_makes_me_admin_with_invite(api):
    team = make_team(api)
    assert team["my_role"] == "admin" and team["member_count"] == 1
    assert team["invite"]["code"].startswith("LAX-")
    mine = api.get("/teams", headers=auth("yerin")).json()
    assert team["id"] in [t["id"] for t in mine]


def test_invite_preview_shows_inviter_name_and_number_to_outsider(api):
    team = make_team(api)
    r = api.post(
        "/invites/preview", json={"code": team["invite"]["code"]}, headers=auth("outsider")
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["inviter_display_name"] == "유예린 #11"
    assert body["member_count"] == 1
    assert (
        api.post(
            "/invites/preview", json={"code": "LAX-ZZZZ"}, headers=auth("outsider")
        ).status_code
        == 404
    )


def test_join_with_approval_then_admin_approves(api):
    team = make_team(api, approval=True)
    r = join(api, team, "jisu")
    assert r.status_code == 201 and r.json()["status"] == "pending"
    # pending member cannot see the roster yet
    assert api.get(f"/teams/{team['id']}/members", headers=auth("jisu")).json() == [
        m
        for m in api.get(f"/teams/{team['id']}/members", headers=auth("jisu")).json()
        if m["user_id"] == uid("jisu")
    ]
    r = api.patch(
        f"/teams/{team['id']}/members/{uid('jisu')}",
        json={"status": "active"},
        headers=auth("yerin"),
    )
    assert r.status_code == 200 and r.json()["status"] == "active"
    names = [
        m["display_name"]
        for m in api.get(f"/teams/{team['id']}/members", headers=auth("jisu")).json()
    ]
    assert set(names) == {"유예린 #11", "김지수 #7"}


def test_jersey_taken_and_self_promotion_refused(api):
    team = make_team(api)
    assert join(api, team, "jisu").status_code == 201
    r = api.patch(
        f"/teams/{team['id']}/members/{uid('jisu')}", json={"jersey": 11}, headers=auth("jisu")
    )
    assert r.status_code == 409 and "등번호" in r.json()["detail"]
    r = api.patch(
        f"/teams/{team['id']}/members/{uid('jisu')}", json={"role": "admin"}, headers=auth("jisu")
    )
    assert r.status_code == 403


def test_last_admin_cannot_leave_and_delete_needs_exact_name(api):
    team = make_team(api)
    r = api.delete(f"/teams/{team['id']}/members/{uid('yerin')}", headers=auth("yerin"))
    assert r.status_code == 400 and "운영진" in r.json()["detail"]
    r = api.delete(
        f"/teams/{team['id']}", params={"confirm_name": "틀린이름"}, headers=auth("yerin")
    )
    assert r.status_code == 400
    r = api.delete(
        f"/teams/{team['id']}", params={"confirm_name": team["name"]}, headers=auth("yerin")
    )
    assert r.status_code == 204


def test_only_admin_edits_team(api):
    team = make_team(api)
    join(api, team, "jisu")
    r = api.patch(f"/teams/{team['id']}", json={"description": "해킹"}, headers=auth("jisu"))
    assert r.status_code == 403
    r = api.patch(f"/teams/{team['id']}", json={"description": "새 소개"}, headers=auth("yerin"))
    assert r.status_code == 200 and r.json()["description"] == "새 소개"


def test_wrong_codes_are_rate_limited(api):
    for _ in range(5):
        r = api.post("/invites/join", json={"code": "LAX-ZZZZ"}, headers=auth("guesser"))
        assert r.status_code == 400
    r = api.post("/invites/join", json={"code": "LAX-ZZZZ"}, headers=auth("guesser"))
    assert r.status_code == 429


# ── Places ──────────────────────────────────────────────
def test_place_stores_only_id_query_and_team_label(api):
    team = make_team(api)
    r = api.get("/places/search", params={"q": "외대 운동장"}, headers=auth("yerin"))
    assert r.headers["cache-control"] == "no-store"
    assert r.json()[0]["kakao_place_id"] == KAKAO_ID

    r = api.post(
        "/places",
        json={
            "query": "외대 운동장",
            "kakao_place_id": KAKAO_ID,
            "name": "외대 대운동장",
            "team_id": team["id"],
        },
        headers=auth("yerin"),
    )
    assert r.status_code == 201, r.text
    place = r.json()
    assert place["name"] == "외대 대운동장" and place["kakao_place_id"] == KAKAO_ID
    assert place["search_query"] == "외대 운동장"
    assert place["map_url"] == f"https://place.map.kakao.com/{KAKAO_ID}"
    for kakao_value in ("road_address", "lat", "lng", "place_name"):
        assert kakao_value not in place  # nothing Kakao returned is stored

    # an id that the search does not return is refused; a name is required
    r = api.post(
        "/places",
        json={"query": "외대 운동장", "kakao_place_id": "999", "name": "가짜"},
        headers=auth("yerin"),
    )
    assert r.status_code == 422
    r = api.post(
        "/places",
        json={"query": "외대 운동장", "kakao_place_id": KAKAO_ID},
        headers=auth("yerin"),
    )
    assert r.status_code == 422

    # the address is searched again when a member opens the place
    join(api, team, "jisu")
    r = api.get(f"/places/{place['id']}/live", headers=auth("jisu"))
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    live = r.json()
    assert live["found"] is True and live["road_address"].endswith("외대로 81")
    r = api.get(f"/places/{place['id']}/live", headers=auth("outsider"))
    assert r.status_code == 404

    # it can be the team's default place
    r = api.patch(
        f"/teams/{team['id']}", json={"home_place_id": place["id"]}, headers=auth("yerin")
    )
    assert r.status_code == 200 and r.json()["home_place_name"] == "외대 대운동장"

    # team members see it, only admins rename it
    listed = api.get("/places", params={"team_id": team["id"]}, headers=auth("jisu")).json()
    assert [p["id"] for p in listed] == [place["id"]]
    r = api.patch(f"/places/{place['id']}", json={"name": "몰래"}, headers=auth("jisu"))
    assert r.status_code == 403
    r = api.patch(f"/places/{place['id']}", json={"name": "대운동장"}, headers=auth("yerin"))
    assert r.status_code == 200 and r.json()["name"] == "대운동장"


def test_place_search_answers_503_without_key(api, monkeypatch):
    from app.config import get_settings

    monkeypatch.setenv("KAKAO_REST_KEY", "")
    get_settings.cache_clear()
    r = api.get("/places/search", params={"q": "외대 운동장"}, headers=auth("mina"))
    assert r.status_code == 503


# ── Schedules and RSVP ──────────────────────────────────
def test_team_schedule_and_rsvp(api):
    team = make_team(api)
    join(api, team, "jisu")
    start = (datetime.now(UTC) + timedelta(days=3)).isoformat()
    deadline = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    body = {
        "team_id": team["id"],
        "type": "friendly",
        "title": "친선전",
        "start_at": start,
        "rsvp_deadline": deadline,
    }
    assert api.post("/schedules", json=body, headers=auth("outsider")).status_code == 403
    assert api.post("/schedules", json=body, headers=auth("jisu")).status_code == 403  # not admin
    s = api.post("/schedules", json=body, headers=auth("yerin")).json()
    r = api.put(f"/schedules/{s['id']}/rsvp", json={"status": "going"}, headers=auth("jisu"))
    assert r.status_code == 200
    one = api.get(f"/schedules/{s['id']}", headers=auth("jisu")).json()
    assert one["my_rsvp"] == "going" and one["going_count"] == 1 and one["member_count"] == 2
    rs = api.get(f"/schedules/{s['id']}/rsvps", headers=auth("yerin")).json()
    assert {(x["display_name"], x["status"]) for x in rs} == {
        ("김지수 #7", "going"),
        ("유예린 #11", None),
    }


def test_rsvp_after_deadline_refused(api):
    team = make_team(api)
    join(api, team, "jisu")
    now = datetime.now(UTC)
    s = api.post(
        "/schedules",
        json={
            "team_id": team["id"],
            "type": "training",
            "title": "마감 지남",
            "start_at": (now + timedelta(days=1)).isoformat(),
            "rsvp_deadline": (now - timedelta(hours=1)).isoformat(),
        },
        headers=auth("yerin"),
    ).json()
    r = api.put(f"/schedules/{s['id']}/rsvp", json={"status": "going"}, headers=auth("jisu"))
    assert r.status_code == 403


# ── Videos ──────────────────────────────────────────────
def test_video_flow(api):
    team = make_team(api)
    join(api, team, "jisu")
    join(api, team, "mina")
    prev = api.post(
        "/videos/resolve",
        json={"url": f"https://www.youtube.com/playlist?list={PL}"},
        headers=auth("jisu"),
    ).json()
    assert prev["kind"] == "playlist" and prev["item_count"] == 8
    r = api.post(
        "/videos",
        json={
            "url": f"https://www.youtube.com/playlist?list={PL}",
            "recorded_on": str(date.today()),
            "team_id": team["id"],
        },
        headers=auth("jisu"),
    )
    assert r.status_code == 201, r.text
    v = r.json()
    assert v["uploader_display_name"] == "김지수 #7" and v["embed_url"].startswith(
        "https://www.youtube-nocookie.com/"
    )
    # teammate sees it, with playlist items; outsider does not
    one = api.get(f"/videos/{v['id']}", headers=auth("mina")).json()
    assert one["items"][0]["video_id"] == VID
    assert api.get(f"/videos/{v['id']}", headers=auth("outsider")).status_code == 404
    # private video hidden from teammates
    api.post(
        "/videos",
        json={
            "url": f"https://youtu.be/{VID}?t=95",
            "recorded_on": str(date.today()),
            "team_id": team["id"],
            "visibility": "private",
        },
        headers=auth("jisu"),
    )
    ids = [
        x["youtube_id"]
        for x in api.get("/videos", params={"team_id": team["id"]}, headers=auth("mina")).json()
    ]
    assert ids == [PL]
    # plain member cannot delete someone else's video, admin can
    assert api.delete(f"/videos/{v['id']}", headers=auth("mina")).status_code == 403
    assert api.delete(f"/videos/{v['id']}", headers=auth("yerin")).status_code == 204


def test_private_and_foreign_links_refused(api):
    r = api.post(
        "/videos/resolve", json={"url": f"https://youtu.be/{PRIVATE}"}, headers=auth("jisu")
    )
    assert r.status_code == 422 and "비공개" in r.json()["detail"]
    r = api.post("/videos/resolve", json={"url": "https://vimeo.com/123456"}, headers=auth("jisu"))
    assert r.status_code == 422


# ── Sessions ────────────────────────────────────────────
CONDITIONS = {
    "gender_mode": "women",
    "session_type": "team",
    "player_count": 10,
    "total_minutes": 60,
    "goals_available": 1,
    "balls_available": 10,
    "space": "full",
    "has_goalie": True,
    "experience": "intermediate",
    "target_skills": ["그라운드볼"],
}


def test_generate_save_lock_and_regenerate(api):
    gen = api.post(
        "/sessions/generate",
        json={"conditions": CONDITIONS, "seed": 4, "use_llm": False},
        headers=auth("yerin"),
    )
    assert gen.status_code == 200, gen.text
    items = gen.json()["items"]
    main = [i for i in items if i["phase"] == "main"]
    assert len(main) >= 2
    to_save = [
        {
            "drill_id": i["drill_id"],
            "phase": i["phase"],
            "minutes": i["minutes"],
            "is_locked": i is main[0],
            "source": "generated",
        }
        for i in items
    ]
    saved = api.post(
        "/sessions",
        json={"title": "수요 훈련", "conditions": CONDITIONS, "items": to_save},
        headers=auth("yerin"),
    )
    assert saved.status_code == 201, saved.text
    sid = saved.json()["id"]
    assert saved.json()["target_skills"] == ["그라운드볼"]
    for seed in (1, 2, 3):
        r = api.post(
            f"/sessions/{sid}/regenerate",
            json={"phase": "main", "seed": seed},
            headers=auth("yerin"),
        )
        assert r.status_code == 200, r.text
        new_main = [i for i in r.json()["items"] if i["phase"] == "main"]
        assert new_main[0]["drill_id"] == main[0]["drill_id"] and new_main[0]["is_locked"] is True
    # someone else cannot read or edit it
    assert api.get(f"/sessions/{sid}", headers=auth("outsider")).status_code == 404
    dup = to_save + [to_save[0]]
    assert (
        api.put(f"/sessions/{sid}/items", json={"items": dup}, headers=auth("yerin")).status_code
        == 422
    )


def test_team_session_editable_by_admin(api):
    team = make_team(api)
    join(api, team, "jisu")
    gen = api.post(
        "/sessions/generate",
        json={"conditions": CONDITIONS, "seed": 8, "use_llm": False},
        headers=auth("jisu"),
    ).json()
    items = [
        {"drill_id": i["drill_id"], "phase": i["phase"], "minutes": i["minutes"]}
        for i in gen["items"]
    ]
    s = api.post(
        "/sessions",
        json={"title": "팀 훈련", "conditions": CONDITIONS, "team_id": team["id"], "items": items},
        headers=auth("jisu"),
    ).json()
    r = api.put(f"/sessions/{s['id']}/items", json={"items": items[::-1]}, headers=auth("yerin"))
    assert r.status_code == 200, r.text
    bad = api.post(
        "/sessions",
        json={"title": "남의 팀", "conditions": CONDITIONS, "team_id": team["id"], "items": items},
        headers=auth("outsider"),
    )
    assert bad.status_code == 403


def test_drills_endpoint_sees_all_300(api):
    rows = api.get("/drills", params={"limit": 200}, headers=auth("outsider")).json()
    rows += api.get(
        "/drills", params={"limit": 200, "offset": 200}, headers=auth("outsider")
    ).json()
    assert len(rows) == 300


# ── Profile ─────────────────────────────────────────────
def test_profile_created_on_first_save_and_updated(api):
    from tests.conftest import make_token

    newcomer = {"Authorization": f"Bearer {make_token(sub=NEWCOMER)}"}
    r = api.get("/me/profile", headers=newcomer)
    assert r.status_code == 200 and r.json()["profile"] is None and r.json()["teams"] == []

    body = {"name": "새내기", "gender": "women", "experience": "beginner", "dominant_hand": "left"}
    r = api.put("/me/profile", json=body, headers=newcomer)
    assert r.status_code == 200, r.text
    assert r.json()["profile"]["name"] == "새내기"
    assert r.json()["profile"]["player_role"] == "field"

    r = api.put("/me/profile", json={**body, "default_jersey": 23}, headers=newcomer)
    assert r.json()["profile"]["default_jersey"] == 23

    r = api.put("/me/profile", json={**body, "name": "Kim"}, headers=newcomer)
    assert r.status_code == 422  # 한글 본명만


def test_my_teams_listed_with_role(api):
    team = make_team(api)
    teams = api.get("/me/profile", headers=auth("yerin")).json()["teams"]
    mine = [t for t in teams if t["team_id"] == team["id"]]
    assert mine and mine[0]["role"] == "admin" and mine[0]["status"] == "active"


def test_join_follows_the_current_team_approval_setting(api):
    team = make_team(api, approval=False)
    code = api.get(f"/teams/{team['id']}/invite", headers=auth("yerin")).json()["code"]
    # the admin turns approval on after the code went out
    r = api.patch(f"/teams/{team['id']}", json={"requires_approval": True}, headers=auth("yerin"))
    assert r.status_code == 200 and r.json()["requires_approval"] is True
    r = api.post("/invites/join", json={"code": code}, headers=auth("jisu"))
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert api.get(f"/teams/{team['id']}", headers=auth("yerin")).json()["pending_count"] == 1
    r = api.post("/invites/join", json={"code": code}, headers=auth("jisu"))
    assert r.status_code == 400 and r.json()["detail"] == "이미 이 팀에 참여했어요"


def test_schedule_shows_team_name_counts_and_who_can_edit(api):
    team = make_team(api)
    join(api, team, "jisu")
    start = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    s = api.post(
        "/schedules",
        json={"team_id": team["id"], "type": "training", "title": "팀 훈련", "start_at": start},
        headers=auth("yerin"),
    ).json()
    assert s["team_name"] == team["name"] and s["can_edit"] is True
    api.put(f"/schedules/{s['id']}/rsvp", json={"status": "maybe"}, headers=auth("jisu"))
    seen = api.get(f"/schedules/{s['id']}", headers=auth("jisu")).json()
    assert seen["can_edit"] is False  # a member, not the creator or an admin
    assert seen["my_rsvp"] == "maybe" and seen["maybe_count"] == 1 and seen["member_count"] == 2
    rows = api.get(f"/schedules/{s['id']}/rsvps", headers=auth("yerin")).json()
    assert {r["display_name"]: r["status"] for r in rows} == {
        "김지수 #7": "maybe",
        "유예린 #11": None,
    }
