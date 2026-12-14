"""Training records: what was run (from run mode, possibly sent later from offline),
how it felt, the feedback on it, and the stats built from them. Records are private:
RLS lets only their owner read or change them."""

from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Response, status
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, model_validator

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.errors import db_errors, not_found
from app.llm.client import TextCaller, call_json
from app.llm.prompts import build_feedback_prompt
from app.llm.validate import Feedback, LogSummary, build_rule_feedback, validate_feedback
from app.routers.sessions import get_llm_caller

router = APIRouter(tags=["logs"])
User = Annotated[CurrentUser, Depends(get_current_user)]
SEOUL = ZoneInfo("Asia/Seoul")
Phase = Literal["warmup", "main", "game", "cooldown"]
Score = Annotated[int, Field(ge=1, le=5)]


class LogDrillIn(BaseModel):
    drill_id: UUID
    phase: Phase
    planned_minutes: int = Field(ge=1, le=180)
    actual_seconds: int | None = Field(default=None, ge=0, le=21600)
    completed: bool


class LogIn(BaseModel):
    session_id: UUID
    schedule_id: UUID | None = None
    started_at: datetime
    ended_at: datetime
    duration_seconds: int = Field(ge=0, le=21600)
    # Made on the phone before sending, so a record sent twice (offline retry) is stored once.
    client_key: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    drills: list[LogDrillIn] = Field(min_length=1, max_length=30)
    focus: Score | None = None
    confidence: Score | None = None
    tension: Score | None = None
    rpe: int | None = Field(default=None, ge=1, le=10)
    reflection: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _order(self) -> "LogIn":
        if self.ended_at < self.started_at:
            raise ValueError("끝난 시각이 시작보다 빨라요")
        return self


class LogPatch(BaseModel):
    focus: Score | None = None
    confidence: Score | None = None
    tension: Score | None = None
    rpe: int | None = Field(default=None, ge=1, le=10)
    reflection: str | None = Field(default=None, max_length=1000)


class LogDrillOut(BaseModel):
    drill_id: UUID
    drill_name: str
    phase: Phase
    planned_minutes: int
    actual_seconds: int | None
    completed: bool


class TechnicalOut(BaseModel):
    strengths: list[str]
    improvements: list[str]
    next_skill: str | None
    next_suggestion: str


class MentalOut(BaseModel):
    encouragement: str
    routines: list[str]


class FeedbackOut(BaseModel):
    technical: TechnicalOut
    mental: MentalOut | None
    source: Literal["rule", "llm"]
    based_on: int
    created_at: datetime


class LogOut(BaseModel):
    id: UUID
    session_id: UUID
    session_title: str
    team_id: UUID | None
    team_name: str | None
    schedule_id: UUID | None
    started_at: datetime
    ended_at: datetime | None
    duration_seconds: int | None
    is_completed: bool
    focus: int | None
    confidence: int | None
    tension: int | None
    rpe: int | None
    reflection: str | None
    drills: list[LogDrillOut]
    # people who answered "참석" on the linked team schedule; null without one
    attendance: int | None
    team_notes: list[str] | None = None  # "팀" tab: attendance, plan done, next team event
    feedback: FeedbackOut | None


class LogListItem(BaseModel):
    id: UUID
    session_id: UUID
    session_title: str
    team_name: str | None
    started_at: datetime
    duration_seconds: int | None
    drill_count: int
    completed_count: int
    has_feedback: bool


class Bar(BaseModel):
    label: str
    minutes: int


class AreaShare(BaseModel):
    area: str
    minutes: int


class MentalPoint(BaseModel):
    label: str
    focus: float | None
    confidence: float | None


class StatsOut(BaseModel):
    period: Literal["week", "month", "all"]
    total_minutes: int
    sessions: int
    previous_minutes: int | None
    bars: list[Bar]
    areas: list[AreaShare]
    weak_hand_minutes: int
    mental: list[MentalPoint]
    log_count: int
    video_count: int
    # trainings logged against a team schedule (출석) and weeks in a row with a log (연속)
    attended: int = 0
    streak_weeks: int = 0
    this_week_logged: bool = False


_LOG = """
select l.*, s.title as session_title, t.name as team_name,
       case when l.schedule_id is null then null
            else (select count(*) from schedule_rsvps r
                  where r.schedule_id = l.schedule_id and r.status = 'going')::int end
         as attendance
from workout_logs l
join training_sessions s on s.id = l.session_id
left join teams t on t.id = l.team_id
where l.id = %s
"""


def _feedback_row(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return {
        "technical": row["technical"],
        "mental": row["mental"],
        "source": row["source"],
        "based_on": row["based_on"],
        "created_at": row["created_at"],
    }


def _read_log(conn: Any, log_id: UUID) -> dict[str, Any]:
    row = conn.execute(_LOG, (log_id,)).fetchone()
    if row is None:
        raise not_found("기록")
    row["drills"] = conn.execute(
        """select ld.drill_id, d.name as drill_name, ld.phase, ld.planned_minutes,
                  ld.actual_seconds, ld.completed
           from log_drills ld join drills d on d.id = ld.drill_id
           where ld.log_id = %s order by ld.order_index""",
        (log_id,),
    ).fetchall()
    row["feedback"] = _feedback_row(
        conn.execute("select * from ai_feedbacks where log_id = %s", (log_id,)).fetchone()
    )
    row["team_notes"] = _team_notes(conn, row) if row["team_id"] else None
    return row


def _team_notes(conn: Any, log: dict[str, Any]) -> list[str]:
    """The "팀" tab of the coach card: plain facts about the team side of this training
    (attendance, how much of the plan got done, the next team event). No AI involved."""
    notes: list[str] = []
    members = conn.execute(
        "select count(*) as n from team_roster where team_id = %s and status = 'active'",
        (log["team_id"],),
    ).fetchone()["n"]
    if log["attendance"] is not None and members:
        notes.append(f"팀원 {members}명 중 {log['attendance']}명이 참석한다고 응답했어요.")
    drills = log["drills"]
    if drills:
        done = sum(1 for d in drills if d["completed"])
        game = [d for d in drills if d["phase"] == "game"]
        line = f"계획한 드릴 {len(drills)}개 중 {done}개를 함께 끝냈어요."
        if game and all(d["completed"] for d in game):
            line += " 게임 구간까지 모두 소화했어요."
        notes.append(line)
    nxt = conn.execute(
        """select s.title, s.start_at,
                  (select r.status from schedule_rsvps r
                    where r.schedule_id = s.id and r.user_id = auth.uid()) as mine
             from schedules s
            where s.team_id = %s and s.start_at > now()
            order by s.start_at limit 1""",
        (log["team_id"],),
    ).fetchone()
    if nxt:
        when = nxt["start_at"].astimezone(SEOUL)
        line = f"다음 팀 일정은 {when.month}월 {when.day}일 {nxt['title']}이에요."
        if nxt["mine"] is None:
            line += " 아직 참석 여부를 알리지 않았어요."
        notes.append(line)
    return notes


@router.post("/logs", status_code=status.HTTP_201_CREATED, response_model=LogOut)
def create_log(body: LogIn, user: User) -> dict[str, Any]:
    with db_errors(), user_tx(user.claims) as conn:
        session = conn.execute(
            "select id, team_id from training_sessions where id = %s", (body.session_id,)
        ).fetchone()
        if session is None:
            raise not_found("훈련")
        done = sum(1 for d in body.drills if d.completed)
        row = conn.execute(
            """insert into workout_logs (user_id, session_id, team_id, schedule_id, started_at,
                 ended_at, duration_seconds, is_completed, focus, confidence, tension, rpe,
                 reflection, client_key)
               values (auth.uid(), %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
               on conflict (user_id, client_key) where client_key is not null do nothing
               returning id""",
            (
                body.session_id,
                session["team_id"],
                body.schedule_id,
                body.started_at,
                body.ended_at,
                body.duration_seconds,
                done == len(body.drills),
                body.focus,
                body.confidence,
                body.tension,
                body.rpe,
                body.reflection,
                body.client_key,
            ),
        ).fetchone()
        if row is None:  # already sent: return what was stored the first time
            row = conn.execute(
                "select id from workout_logs where user_id = auth.uid() and client_key = %s",
                (body.client_key,),
            ).fetchone()
            return _read_log(conn, row["id"])
        for n, d in enumerate(body.drills):
            conn.execute(
                """insert into log_drills (log_id, order_index, drill_id, phase, planned_minutes,
                                           actual_seconds, completed)
                   values (%s, %s, %s, %s::drill_phase, %s, %s, %s)""",
                (
                    row["id"],
                    n,
                    d.drill_id,
                    d.phase,
                    d.planned_minutes,
                    d.actual_seconds,
                    d.completed,
                ),
            )
        return _read_log(conn, row["id"])


@router.get("/logs", response_model=list[LogListItem])
def list_logs(user: User, limit: Annotated[int, Query(ge=1, le=100)] = 30) -> list[dict[str, Any]]:
    with user_tx(user.claims) as conn:
        return conn.execute(
            """select l.id, l.session_id, s.title as session_title, t.name as team_name,
                      l.started_at, l.duration_seconds,
                      (select count(*) from log_drills d where d.log_id = l.id)::int as drill_count,
                      (select count(*) from log_drills d where d.log_id = l.id and d.completed)::int
                        as completed_count,
                      exists (select 1 from ai_feedbacks f where f.log_id = l.id) as has_feedback
               from workout_logs l
               join training_sessions s on s.id = l.session_id
               left join teams t on t.id = l.team_id
               where l.user_id = auth.uid()
               order by l.started_at desc limit %s""",
            (limit,),
        ).fetchall()


@router.get("/logs/{log_id}", response_model=LogOut)
def read_log(log_id: UUID, user: User) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        return _read_log(conn, log_id)


@router.patch("/logs/{log_id}", response_model=LogOut)
def update_log(log_id: UUID, body: LogPatch, user: User) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    with db_errors(), user_tx(user.claims) as conn:
        _read_log(conn, log_id)
        if changes:
            cols = ", ".join(f"{k} = %({k})s" for k in changes)
            conn.execute(
                f"update workout_logs set {cols} where id = %(id)s", {**changes, "id": log_id}
            )
        return _read_log(conn, log_id)


@router.delete("/logs/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_log(log_id: UUID, user: User) -> Response:
    with db_errors(), user_tx(user.claims) as conn:
        if (
            conn.execute(
                "delete from workout_logs where id = %s returning id", (log_id,)
            ).fetchone()
            is None
        ):
            raise not_found("기록")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Feedback ─────────────────────────────────────────────

_SUMMARY = """
select l.id, l.rpe, l.confidence, l.focus, l.tension, l.reflection,
       coalesce(avg(case when ld.completed then 1.0 else 0.0 end), 0) as completion_rate,
       coalesce(array_agg(distinct k.name) filter (where ld.completed and k.name is not null), '{}')
         as completed_skills,
       coalesce(array_agg(distinct k.name)
                  filter (where not ld.completed and k.name is not null), '{}') as skipped_skills
from workout_logs l
left join log_drills ld on ld.log_id = l.id
left join drill_skills ds on ds.drill_id = ld.drill_id
left join skills k on k.id = ds.skill_id
"""


def _summary(row: dict[str, Any]) -> LogSummary:
    return LogSummary(
        completion_rate=float(row["completion_rate"]),
        rpe=row["rpe"],
        confidence=row["confidence"],
        focus=row["focus"],
        tension=row["tension"],
        has_reflection=bool(row["reflection"]),
        completed_skills=list(row["completed_skills"]),
        skipped_skills=[s for s in row["skipped_skills"] if s not in row["completed_skills"]],
    )


def _to_json(fb: Feedback) -> tuple[dict[str, Any], dict[str, Any] | None]:
    t = fb.technical
    technical = {
        "strengths": t.strengths,
        "improvements": t.improvements,
        "next_skill": t.next_skill,
        "next_suggestion": t.next_suggestion,
    }
    mental = (
        {"encouragement": fb.mental.encouragement, "routines": fb.mental.routines}
        if fb.mental
        else None
    )
    return technical, mental


@router.post("/logs/{log_id}/feedback", response_model=FeedbackOut)
def make_feedback(
    log_id: UUID,
    user: User,
    llm: Annotated[TextCaller | None, Depends(get_llm_caller)],
) -> dict[str, Any]:
    """Feedback from this record and up to 5 earlier ones. The LLM writes it when it is set up
    and its answer passes the checks; otherwise the rules do. Made again on each call."""
    with db_errors(), user_tx(user.claims) as conn:
        log = _read_log(conn, log_id)
        rows = conn.execute(
            _SUMMARY
            + """ where l.user_id = auth.uid() and (l.id = %s or l.started_at < %s)
                  group by l.id order by l.started_at desc limit 6""",
            (log_id, log["started_at"]),
        ).fetchall()
        current = next(r for r in rows if r["id"] == log_id)
        recent = [_summary(r) for r in rows if r["id"] != log_id][:5]
        summary = _summary(current)
        want_mental = any(v is not None for v in (log["focus"], log["confidence"], log["tension"]))
        want_mental = want_mental or bool(log["reflection"])
        skill_names = [r["name"] for r in conn.execute("select name from skills order by id")]

        prompt = build_feedback_prompt(
            current=summary,
            recent=recent,
            reflection=log["reflection"],
            target_skill=None,
            skill_names=skill_names,
            want_mental=want_mental,
        )
        fb = call_json(
            llm,
            prompt,
            lambda raw: validate_feedback(raw, skill_names=skill_names, want_mental=want_mental),
        )
        source = "llm"
        if fb is None:
            fb, source = build_rule_feedback(summary, recent), "rule"
        technical, mental = _to_json(fb)
        conn.execute(
            """insert into ai_feedbacks (log_id, user_id, technical, mental, model, source,
                                         based_on)
               values (%s, auth.uid(), %s, %s, %s, %s, %s)
               on conflict (log_id) do update set technical = excluded.technical,
                 mental = excluded.mental, model = excluded.model, source = excluded.source,
                 based_on = excluded.based_on, created_at = now()""",
            (
                log_id,
                psycopg_json(technical),
                psycopg_json(mental),
                "rules" if source == "rule" else "llm",
                source,
                1 + len(recent),
            ),
        )
        conn.execute("insert into usage_logs (user_id, kind) values (auth.uid(), 'feedback')")
        return _feedback_row(
            conn.execute("select * from ai_feedbacks where log_id = %s", (log_id,)).fetchone()
        )  # type: ignore[return-value]


def psycopg_json(value: Any) -> Any:
    return None if value is None else Jsonb(value)


# ── Stats ────────────────────────────────────────────────

WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"]


def _period(period: str, today: date) -> tuple[date | None, date, date | None]:
    """(start, end exclusive, previous start) as Seoul calendar days."""
    if period == "week":
        start = today - timedelta(days=today.weekday())
        return start, start + timedelta(days=7), start - timedelta(days=7)
    if period == "month":
        start = today.replace(day=1)
        nxt = (start + timedelta(days=32)).replace(day=1)
        prev = (start - timedelta(days=1)).replace(day=1)
        return start, nxt, prev
    return None, today + timedelta(days=1), None


@router.get("/stats", response_model=StatsOut)
def stats(
    user: User, period: Annotated[Literal["week", "month", "all"], Query()] = "week"
) -> dict[str, Any]:
    today = datetime.now(SEOUL).date()
    start, end, prev = _period(period, today)
    day = "(l.started_at at time zone 'Asia/Seoul')::date"
    minutes = "coalesce(l.duration_seconds, extract(epoch from l.ended_at - l.started_at)::int, 0)"
    within = f"l.user_id = auth.uid() and {day} < %(end)s" + (
        f" and {day} >= %(start)s" if start else ""
    )
    args = {"start": start, "end": end, "prev": prev}
    with user_tx(user.claims) as conn:
        per_day = conn.execute(
            f"""select {day} as day, sum({minutes})::int / 60 as minutes, count(*)::int as n
                from workout_logs l where {within} group by 1""",
            args,
        ).fetchall()
        previous = None
        if prev and start:
            previous = conn.execute(
                f"""select coalesce(sum({minutes}), 0)::int / 60 as m from workout_logs l
                    where l.user_id = auth.uid() and {day} >= %(prev)s and {day} < %(start)s""",
                args,
            ).fetchone()["m"]
        areas = conn.execute(
            f"""select coalesce(d.area::text, 'other') as area,
                       (sum(coalesce(ld.actual_seconds, ld.planned_minutes * 60)) / 60)::int
                         as minutes
                from log_drills ld join workout_logs l on l.id = ld.log_id
                join drills d on d.id = ld.drill_id
                where {within} and ld.completed group by 1 order by 2 desc""",
            args,
        ).fetchall()
        weak = conn.execute(
            f"""select coalesce(sum(coalesce(ld.actual_seconds, ld.planned_minutes * 60)) / 60,
                                0)::int as m
                from log_drills ld join workout_logs l on l.id = ld.log_id
                join drills d on d.id = ld.drill_id
                join profiles p on p.id = l.user_id
                where {within} and ld.completed and d.hand is not null
                  and d.hand::text <> coalesce(p.dominant_hand::text, 'right')""",
            args,
        ).fetchone()["m"]
        week0 = today - timedelta(days=today.weekday()) - timedelta(weeks=5)
        mental_rows = conn.execute(
            f"""select ({day} - %(w0)s) / 7 as w, avg(l.focus)::float as focus,
                       avg(l.confidence)::float as confidence
                from workout_logs l
                where l.user_id = auth.uid() and {day} >= %(w0)s group by 1""",
            {"w0": week0},
        ).fetchall()
        log_count = conn.execute(
            "select count(*)::int as n from workout_logs where user_id = auth.uid()"
        ).fetchone()["n"]
        video_count = conn.execute("select count(*)::int as n from training_videos").fetchone()["n"]
        attended = conn.execute(
            """select count(*)::int as n from workout_logs
               where user_id = auth.uid() and schedule_id is not null"""
        ).fetchone()["n"]
        weeks = {
            r["w"]
            for r in conn.execute(
                f"""select distinct date_trunc('week', {day})::date as w
                    from workout_logs l where l.user_id = auth.uid()"""
            ).fetchall()
        }

    by_day = {r["day"]: r for r in per_day}
    bars: list[dict[str, Any]] = []
    if period == "week" and start:
        bars = [
            {
                "label": WEEKDAYS[i],
                "minutes": by_day.get(start + timedelta(days=i), {}).get("minutes", 0),
            }
            for i in range(7)
        ]
    elif period == "month" and start:
        n = 0
        d = start
        while d < end:
            wk_end = min(end, d + timedelta(days=7 - d.weekday()))
            m = sum(r["minutes"] for k, r in by_day.items() if d <= k < wk_end)
            n += 1
            bars.append({"label": f"{n}주", "minutes": m})
            d = wk_end
    else:
        months: dict[str, int] = {}
        for k, r in by_day.items():
            months[f"{k.year}-{k.month:02d}"] = (
                months.get(f"{k.year}-{k.month:02d}", 0) + r["minutes"]
            )
        y, m = today.year, today.month
        for _ in range(12):
            bars.append({"label": f"{m}월", "minutes": months.get(f"{y}-{m:02d}", 0)})
            y, m = (y, m - 1) if m > 1 else (y - 1, 12)
        bars.reverse()

    mental_by = {int(r["w"]): r for r in mental_rows}
    mental = [
        {
            "label": f"{i + 1}주",
            "focus": mental_by[i]["focus"] if i in mental_by else None,
            "confidence": mental_by[i]["confidence"] if i in mental_by else None,
        }
        for i in range(6)
    ]
    this_week = today - timedelta(days=today.weekday())
    streak, w = 0, this_week if this_week in weeks else this_week - timedelta(weeks=1)
    while w in weeks:
        streak += 1
        w -= timedelta(weeks=1)
    return {
        "attended": attended,
        "streak_weeks": streak,
        "this_week_logged": this_week in weeks,
        "period": period,
        "total_minutes": sum(r["minutes"] for r in per_day),
        "sessions": sum(r["n"] for r in per_day),
        "previous_minutes": previous,
        "bars": bars,
        "areas": areas,
        "weak_hand_minutes": weak,
        "mental": mental,
        "log_count": log_count,
        "video_count": video_count,
    }
