"""Training records from run mode, feedback and stats, against the real database."""

import uuid
from datetime import UTC, datetime, timedelta

from tests.db.conftest import auth
from tests.db.test_flows import V2, _draft, join, make_team


def _session(api, who="yerin", team=None):
    items = _draft(api, who=who)
    body = {"title": "기록용 훈련", "conditions": V2, "items": items}
    if team:
        body["team_id"] = team["id"]
    r = api.post("/sessions", json=body, headers=auth(who))
    assert r.status_code == 201, r.text
    return r.json()


def _log_body(session, key=None, done=None, minutes_ago=80, schedule_id=None):
    start = datetime.now(UTC) - timedelta(minutes=minutes_ago)
    items = session["items"]
    done = len(items) if done is None else done
    return {
        "session_id": session["id"],
        "schedule_id": schedule_id,
        "started_at": start.isoformat(),
        "ended_at": (start + timedelta(minutes=70)).isoformat(),
        "duration_seconds": 70 * 60,
        "client_key": key or uuid.uuid4().hex,
        "drills": [
            {
                "drill_id": i["drill_id"],
                "phase": i["phase"],
                "planned_minutes": i["minutes"],
                "actual_seconds": i["minutes"] * 60,
                "completed": n < done,
            }
            for n, i in enumerate(items)
        ],
    }


def test_log_is_stored_once_and_private(api):
    s = _session(api)
    body = _log_body(s, key="offline-key-123", done=len(s["items"]) - 1)
    r = api.post("/logs", json=body, headers=auth("yerin"))
    assert r.status_code == 201, r.text
    log = r.json()
    assert log["session_title"] == "기록용 훈련"
    assert len(log["drills"]) == len(s["items"]) and log["drills"][0]["drill_name"]
    assert log["is_completed"] is False and log["attendance"] is None
    assert log["team_notes"] is None
    again = api.post("/logs", json=body, headers=auth("yerin"))
    assert again.status_code == 201 and again.json()["id"] == log["id"]
    listed = api.get("/logs", headers=auth("yerin")).json()
    assert [x["id"] for x in listed].count(log["id"]) == 1
    row = next(x for x in listed if x["id"] == log["id"])
    assert row["completed_count"] == len(s["items"]) - 1
    assert api.get(f"/logs/{log['id']}", headers=auth("jisu")).status_code == 404
    bad = {**_log_body(s), "ended_at": body["started_at"], "started_at": body["ended_at"]}
    assert api.post("/logs", json=bad, headers=auth("yerin")).status_code == 422


def test_editing_the_session_keeps_the_record(api):
    s = _session(api)
    log = api.post("/logs", json=_log_body(s), headers=auth("yerin")).json()
    new_items = [
        {"drill_id": i["drill_id"], "phase": i["phase"], "minutes": i["minutes"]}
        for i in s["items"][::-1]
    ]
    r = api.put(f"/sessions/{s['id']}/items", json={"items": new_items}, headers=auth("yerin"))
    assert r.status_code == 200
    after = api.get(f"/logs/{log['id']}", headers=auth("yerin")).json()
    assert [d["drill_id"] for d in after["drills"]] == [i["drill_id"] for i in s["items"]]
    # a session with records cannot be deleted
    assert api.delete(f"/sessions/{s['id']}", headers=auth("yerin")).status_code == 409


def test_team_record_counts_attendance(api):
    team = make_team(api)
    join(api, team, "jisu")
    s = _session(api, team=team)
    start = (datetime.now(UTC) - timedelta(hours=2)).replace(microsecond=0)
    sch = api.post(
        "/schedules",
        json={
            "team_id": team["id"],
            "type": "training",
            "title": "훈련",
            "start_at": start.isoformat(),
        },
        headers=auth("yerin"),
    ).json()
    for who in ("yerin", "jisu"):
        api.put(f"/schedules/{sch['id']}/rsvp", json={"status": "going"}, headers=auth(who))
    log = api.post("/logs", json=_log_body(s, schedule_id=sch["id"]), headers=auth("jisu")).json()
    assert log["team_name"] == team["name"] and log["attendance"] == 2
    notes = log["team_notes"]
    assert notes[0] == "팀원 2명 중 2명이 참석한다고 응답했어요."
    assert notes[1].startswith(f"계획한 드릴 {len(s['items'])}개 중 {len(s['items'])}개를")


def test_scores_and_rule_feedback(api):
    other = _session(api)  # someone else's personal session cannot be logged
    assert api.post("/logs", json=_log_body(other), headers=auth("mina")).status_code == 404
    s = _session(api, who="mina")
    log = api.post("/logs", json=_log_body(s, done=1), headers=auth("mina")).json()
    r = api.patch(
        f"/logs/{log['id']}",
        json={"focus": 2, "confidence": 2, "tension": 4, "reflection": "후반에 판단이 늦었다"},
        headers=auth("mina"),
    )
    assert r.status_code == 200 and r.json()["focus"] == 2
    assert (
        api.patch(f"/logs/{log['id']}", json={"focus": 6}, headers=auth("mina")).status_code == 422
    )
    fb = api.post(f"/logs/{log['id']}/feedback", headers=auth("mina"))
    assert fb.status_code == 200, fb.text
    fb = fb.json()
    assert fb["source"] == "rule"  # no LLM key in tests
    assert fb["technical"]["improvements"] and fb["mental"]["routines"]
    again = api.post(f"/logs/{log['id']}/feedback", headers=auth("mina")).json()
    assert again["created_at"] >= fb["created_at"]
    assert (
        api.get(f"/logs/{log['id']}", headers=auth("mina")).json()["feedback"]["source"] == "rule"
    )
    assert api.post(f"/logs/{log['id']}/feedback", headers=auth("jisu")).status_code == 404


def test_stats_week(api):
    s = _session(api, who="outsider")
    before = api.get("/stats", headers=auth("outsider")).json()
    api.post("/logs", json=_log_body(s, minutes_ago=75), headers=auth("outsider"))
    after = api.get("/stats", params={"period": "week"}, headers=auth("outsider")).json()
    assert after["total_minutes"] == before["total_minutes"] + 70
    assert after["sessions"] == before["sessions"] + 1
    assert (
        len(after["bars"]) == 7
        and sum(b["minutes"] for b in after["bars"]) == after["total_minutes"]
    )
    assert sum(a["minutes"] for a in after["areas"]) > 0
    assert len(after["mental"]) == 6
    assert after["this_week_logged"] is True and after["streak_weeks"] >= 1
    assert after["attended"] >= 0
    for p in ("month", "all"):
        r = api.get("/stats", params={"period": p}, headers=auth("outsider"))
        assert r.status_code == 200 and r.json()["total_minutes"] >= 70
    assert (
        len(api.get("/stats", params={"period": "all"}, headers=auth("outsider")).json()["bars"])
        == 12
    )
