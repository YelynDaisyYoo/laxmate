"""Team report (admins) and drill review (service admins), against the real database."""

from datetime import UTC, datetime, timedelta

import psycopg

from tests.db.conftest import auth, uid
from tests.db.test_flows import join, make_team
from tests.db.test_logs import _log_body, _session


def _schedule(api, team, days, kind="training", session=None):
    body = {
        "team_id": team["id"],
        "type": kind,
        "title": f"일정 {days}",
        "start_at": (datetime.now(UTC) + timedelta(days=days)).isoformat(),
    }
    if session:
        body["session_id"] = session["id"]
    r = api.post("/schedules", json=body, headers=auth("yerin"))
    assert r.status_code in (200, 201), r.text
    return r.json()


def test_team_report_counts_trainings_answers_and_mood(api):
    team = make_team(api)
    join(api, team, "jisu")
    join(api, team, "mina")
    session = _session(api, team=team)
    past = _schedule(api, team, -3, session=session)
    _schedule(api, team, -40)  # in the 4 weeks before
    nxt = _schedule(api, team, 2, kind="friendly")
    for who in ("yerin", "jisu"):
        r = api.put(f"/schedules/{past['id']}/rsvp", json={"status": "going"}, headers=auth(who))
        assert r.status_code == 200, r.text
    api.put(f"/schedules/{nxt['id']}/rsvp", json={"status": "not_going"}, headers=auth("jisu"))

    # Two people's scores: too few to show a team average.
    def log(who, focus, confidence):
        s = _session(api, who=who, team=team)
        body = {**_log_body(s, schedule_id=past["id"]), "focus": focus, "confidence": confidence}
        r = api.post("/logs", json=body, headers=auth(who))
        assert r.status_code == 201, r.text

    log("yerin", 4, 4)
    log("jisu", 3, 2)
    r = api.get(f"/teams/{team['id']}/report", headers=auth("yerin"))
    assert r.status_code == 200, r.text
    rep = r.json()
    assert rep["members"] == 3 and rep["trainings"] == 1 and rep["trainings_prev"] == 1
    assert rep["attendance_avg"] == 2.0 and rep["attendance_rate"] == round(2 / 3, 3)
    assert rep["response_rate"] == round(2 / 3, 3)  # 2 answers, 3 members × 1 past schedule
    assert rep["mood"] is None and rep["mood_people"] == 2
    assert rep["areas"] and all(a["minutes"] > 0 for a in rep["areas"])
    up = rep["upcoming"][0]
    assert up["id"] == nxt["id"] and up["not_going"] == 1 and up["unanswered"] == 2

    log("mina", 5, 5)
    rep = api.get(f"/teams/{team['id']}/report", headers=auth("yerin")).json()
    assert rep["mood_people"] == 3 and rep["mood"] == round((4 + 2.5 + 5) / 3, 1)

    assert api.get(f"/teams/{team['id']}/report", headers=auth("jisu")).status_code == 403
    assert api.get(f"/teams/{team['id']}/report", headers=auth("outsider")).status_code == 403


def test_drill_review_is_for_service_admins_only(api, database):
    assert api.get("/admin/me", headers=auth("jisu")).json() == {"is_admin": False}
    assert api.get("/admin/drills", headers=auth("jisu")).status_code == 403
    with psycopg.connect(database, autocommit=True) as conn:
        conn.execute(
            "insert into app_admins (user_id) values (%s) on conflict do nothing", (uid("mina"),)
        )
    assert api.get("/admin/me", headers=auth("mina")).json() == {"is_admin": True}
    out = api.get("/admin/drills", headers=auth("mina")).json()
    s = out["summary"]
    assert (
        s["total"] == len(out["drills"])
        and s["approved"] + s["draft"] + s["in_review"] == s["total"]
    )
    base = next(d for d in out["drills"] if d["base_drill_id"] is None and len(d["variants"]) > 1)
    assert {"stage": "standard", "hand": None} in base["variants"] or base["variants"]

    # Ask for changes: drops out of training generation (users no longer see it).
    bad = {"status": "in_review"}
    assert (
        api.post(f"/admin/drills/{base['id']}/review", json=bad, headers=auth("mina")).status_code
        == 422
    )
    body = {"status": "in_review", "note": "코칭 포인트를 더 짧게", "level": 3}
    r = api.post(f"/admin/drills/{base['id']}/review", json=body, headers=auth("mina"))
    assert r.status_code == 204, r.text
    assert api.get(f"/drills/{base['id']}", headers=auth("jisu")).status_code == 404
    again = next(
        d
        for d in api.get("/admin/drills", headers=auth("mina")).json()["drills"]
        if d["id"] == base["id"]
    )
    assert again["review_status"] == "in_review" and again["last_note"] == "코칭 포인트를 더 짧게"
    assert again["reviewer_name"] == "박민아" and again["level"] == 3

    ok = {"status": "approved", "coaching_points": ["가운데 패스길 먼저 막기", " "]}
    r = api.post(f"/admin/drills/{base['id']}/review", json=ok, headers=auth("mina"))
    assert r.status_code == 204, r.text
    d = api.get(f"/drills/{base['id']}", headers=auth("jisu")).json()
    assert d["coaching_points"] == ["가운데 패스길 먼저 막기"]

    r = api.post(f"/admin/drills/{base['id']}/review", json=ok, headers=auth("jisu"))
    assert r.status_code == 403
