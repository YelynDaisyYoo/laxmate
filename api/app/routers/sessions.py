from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.drills import DrillLoader, get_drill_loader
from app.engine.compose import (
    compose_session,
    find_alternatives,
    regenerate_phase,
    validate_edit,
)
from app.engine.rules import validate_conditions
from app.engine.types import PHASES, Area, Conditions, NoCandidatesError, PlanItem
from app.errors import db_errors, not_found
from app.llm.client import TextCaller, anthropic_caller, call_json
from app.llm.prompts import build_plan_prompt
from app.llm.validate import PlanCheckContext, validate_llm_plan

router = APIRouter(prefix="/sessions", tags=["sessions"])


class ConditionsIn(BaseModel):
    gender_mode: Literal["men", "women", "mixed"]
    session_type: Literal["individual", "team"]
    player_count: int
    total_minutes: int
    goals_available: int
    balls_available: int
    space: Literal["small", "half", "full"]
    has_goalie: bool
    experience: Literal["novice", "beginner", "intermediate", "advanced"]
    target_skills: list[str] = Field(default_factory=list)
    format: Literal["sixes", "field"] = "sixes"
    focus_areas: list[Area] = Field(default_factory=list, max_length=2)
    max_contact: Literal["none", "limited", "full"] | None = None
    include_weak_hand: bool = False
    dominant_hand: Literal["right", "left"] = "right"

    def to_engine(self) -> Conditions:
        c = Conditions(
            **{
                **self.model_dump(),
                "target_skills": tuple(self.target_skills),
                "focus_areas": tuple(self.focus_areas),
            }
        )
        errors = validate_conditions(c)
        if errors:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=errors)
        return c


class GenerateIn(BaseModel):
    conditions: ConditionsIn
    seed: int | None = None
    use_llm: bool = True


class PlanItemOut(BaseModel):
    drill_id: str
    drill_name: str
    drill_level: int | None = None
    phase: Literal["warmup", "main", "game", "cooldown"]
    minutes: int
    coaching_point: str | None = None


class GenerateOut(BaseModel):
    items: list[PlanItemOut]
    budgets: dict[str, int]
    shortage: list[str]
    generated_by: Literal["rule", "rule_llm"]


def get_llm_caller() -> TextCaller | None:
    return anthropic_caller()


@router.post("/generate", response_model=GenerateOut)
def generate_session(
    body: GenerateIn,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    load: Annotated[DrillLoader, Depends(get_drill_loader)],
    llm: Annotated[TextCaller | None, Depends(get_llm_caller)],
) -> GenerateOut:
    """Rules build the session; the LLM may reorder it and add coaching points.
    An LLM answer that fails validation is discarded and the rule result is returned."""
    c = body.conditions.to_engine()
    drills = load(user.claims)
    try:
        composed = compose_session(drills, c, body.seed)
    except NoCandidatesError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=[exc.message]) from exc

    items, generated_by = composed.items, "rule"
    if body.use_llm:
        prompt = build_plan_prompt(
            conditions=c,
            drills=drills,
            pools=composed.pools,
            budgets=composed.budgets,
            draft=composed.items,
        )
        ctx = PlanCheckContext(prompt.code_to_id, composed.pools, composed.budgets)
        refined = call_json(llm, prompt, lambda raw: validate_llm_plan(raw, ctx))
        if refined is not None:
            items, generated_by = refined, "rule_llm"

    names = {d.id: d.name for d in drills}
    levels = {d.id: d.level for d in drills}
    return GenerateOut(
        items=[
            PlanItemOut(
                drill_id=it.drill_id,
                drill_name=names.get(it.drill_id, ""),
                drill_level=levels.get(it.drill_id),
                phase=it.phase,
                minutes=it.minutes,
                coaching_point=it.coaching_point,
            )
            for it in items
        ],
        budgets=dict(composed.budgets),
        shortage=list(composed.shortage),
        generated_by=generated_by,
    )


# ── Saved sessions: save, read, edit (with 확정·출처), regenerate around locked drills ──

Source = Literal["generated", "picked", "swapped"]


class SavedItemIn(BaseModel):
    drill_id: UUID
    phase: Literal["warmup", "main", "game", "cooldown"]
    minutes: int = Field(ge=2, le=90)
    coaching_point: str | None = Field(default=None, max_length=200)
    is_locked: bool = False
    source: Source = "generated"


class SaveIn(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    conditions: ConditionsIn
    team_id: UUID | None = None
    generated_by: Literal["rule", "rule_llm"] = "rule"
    items: list[SavedItemIn] = Field(min_length=3, max_length=30)


class ItemsIn(BaseModel):
    items: list[SavedItemIn] = Field(min_length=3, max_length=30)


class RegenerateIn(BaseModel):
    phase: Literal["warmup", "main", "game", "cooldown"]
    seed: int | None = None


class SessionPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=60)
    # 템플릿: the team (or I) can start new trainings from this one
    is_template: bool | None = None


class DraftIn(BaseModel):
    """A session being edited in the app, saved or not yet saved."""

    conditions: ConditionsIn
    items: list[SavedItemIn] = Field(min_length=1, max_length=30)


class RebuildIn(DraftIn):
    seed: int | None = None


class AlternativesIn(DraftIn):
    index: int = Field(ge=0)
    count: int = Field(default=3, ge=1, le=10)


class SavedItemOut(BaseModel):
    drill_id: UUID
    drill_name: str
    drill_level: int | None = None
    phase: Literal["warmup", "main", "game", "cooldown"]
    minutes: int
    coaching_point: str | None
    is_locked: bool
    source: Source


class RebuildOut(BaseModel):
    items: list[SavedItemOut]


class SessionOut(BaseModel):
    id: UUID
    title: str
    is_template: bool
    user_id: UUID
    team_id: UUID | None
    team_name: str | None
    can_edit: bool
    generated_by: Literal["rule", "rule_llm"]
    conditions: ConditionsIn
    items: list[SavedItemOut]
    created_at: datetime
    updated_at: datetime


class ScheduleRef(BaseModel):
    id: UUID
    start_at: datetime


class ScheduleRefWithCount(ScheduleRef):
    going_count: int


class SessionSummary(BaseModel):
    id: UUID
    title: str
    team_id: UUID | None
    total_minutes: int
    player_count: int
    drill_count: int
    can_edit: bool
    is_template: bool
    focus_areas: list[Area]
    max_contact: Literal["none", "limited", "full"] | None
    updated_at: datetime
    next_schedule: ScheduleRef | None
    # the last schedule it ran on, with how many said 참석
    last_schedule: ScheduleRefWithCount | None


def _check_items(items: list[SavedItemIn]) -> None:
    plan = [PlanItem(str(i.drill_id), i.phase, i.minutes) for i in items]
    errors = validate_edit(plan)
    if errors:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=errors)


def _write_items(conn: Any, session_id: UUID, items: list[SavedItemIn]) -> None:
    conn.execute("delete from session_drills where session_id = %s", (session_id,))
    order = {p: n for n, p in enumerate(PHASES)}
    ranked = sorted(enumerate(items), key=lambda x: (order[x[1].phase], x[0]))
    for idx, (_, it) in enumerate(ranked):
        conn.execute(
            """insert into session_drills (session_id, drill_id, phase, order_index, minutes,
                                           coaching_point, is_locked, source)
               values (%s, %s, %s::drill_phase, %s, %s, %s, %s, %s::drill_source)""",
            (
                session_id,
                it.drill_id,
                it.phase,
                idx,
                it.minutes,
                it.coaching_point,
                it.is_locked,
                it.source,
            ),
        )


_CAN_EDIT = "(s.user_id = auth.uid() or (s.team_id is not null and is_team_admin(s.team_id)))"


def _read_session(conn: Any, session_id: UUID) -> dict[str, Any]:
    s = conn.execute(
        f"""select s.*, s.focus_areas::text[] as focus_area_list,
                   t.name as team_name, {_CAN_EDIT} as can_edit,
                   coalesce(array(select k.name from skills k
                                  where k.id = any(s.target_skill_ids) order by k.id), '{{}}')
                    as target_skills,
                   p.experience::text as profile_experience,
                   p.dominant_hand::text as profile_hand
           from training_sessions s
           left join teams t on t.id = s.team_id
           left join profiles p on p.id = auth.uid()
           where s.id = %s""",
        (session_id,),
    ).fetchone()
    if s is None:
        raise not_found("훈련")
    s["items"] = conn.execute(
        """select sd.drill_id, d.name as drill_name, d.level as drill_level, sd.phase,
                  sd.minutes, sd.coaching_point, sd.is_locked, sd.source, sd.order_index
           from session_drills sd join drills d on d.id = sd.drill_id
           where sd.session_id = %s order by sd.order_index""",
        (session_id,),
    ).fetchall()
    s["conditions"] = {
        "gender_mode": s["gender_mode"],
        "session_type": s["session_type"],
        "player_count": s["player_count"],
        "total_minutes": s["total_minutes"],
        "goals_available": s["goals_available"],
        "balls_available": s["balls_available"],
        "space": s["space"] or "full",
        "has_goalie": s["has_goalie"],
        # Saved with the session since 0011; older sessions fall back to the reader's profile.
        "experience": s["experience"] or s["profile_experience"] or "beginner",
        "target_skills": list(s["target_skills"]),
        "format": s["format"],
        "focus_areas": list(s["focus_area_list"] or []),
        "max_contact": s["max_contact"],
        "include_weak_hand": s["include_weak_hand"],
        "dominant_hand": s["dominant_hand"] or s["profile_hand"] or "right",
    }
    return s


@router.post("", status_code=status.HTTP_201_CREATED, response_model=SessionOut)
def save_session(
    body: SaveIn, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    _check_items(body.items)
    body.conditions.to_engine()
    c = body.conditions
    with db_errors(), user_tx(user.claims) as conn:
        skill_ids = [
            r["id"]
            for r in conn.execute(
                "select id from skills where name = any(%s) order by id", (c.target_skills,)
            ).fetchall()
        ]
        if len(skill_ids) != len(set(c.target_skills)):
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail="모르는 기술이 있어요"
            )
        row = conn.execute(
            """insert into training_sessions (user_id, team_id, title, gender_mode, session_type,
                 player_count, total_minutes, goals_available, balls_available, space, has_goalie,
                 target_skill_id, target_skill_ids, format, generated_by, status,
                 focus_areas, max_contact, include_weak_hand, dominant_hand, experience)
               values (auth.uid(), %s, %s, %s::gender_mode, %s::session_type, %s, %s, %s, %s, %s,
                       %s, %s, %s, %s::lax_format, %s::generated_by, 'saved',
                       %s::drill_area[], %s::contact_level, %s, %s::dominant_hand,
                       %s::experience_level)
               returning id""",
            (
                body.team_id,
                body.title,
                c.gender_mode,
                c.session_type,
                c.player_count,
                c.total_minutes,
                c.goals_available,
                c.balls_available,
                c.space,
                c.has_goalie,
                skill_ids[0] if skill_ids else None,
                skill_ids,
                c.format,
                body.generated_by,
                list(c.focus_areas),
                c.max_contact,
                c.include_weak_hand,
                c.dominant_hand,
                c.experience,
            ),
        ).fetchone()
        _write_items(conn, row["id"], body.items)
        return _read_session(conn, row["id"])


@router.get("", response_model=list[SessionSummary])
def list_sessions(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    team_id: Annotated[UUID | None, Query()] = None,
) -> list[dict[str, Any]]:
    """Without team_id: my personal sessions. With it: that team's saved sessions."""
    where = (
        "s.team_id = %(team)s and s.status = 'saved'"
        if team_id
        else "s.team_id is null and s.user_id = auth.uid()"
    )
    with user_tx(user.claims) as conn:
        rows = conn.execute(
            f"""select s.id, s.title, s.team_id, s.total_minutes, s.player_count, s.updated_at,
                       s.is_template, s.focus_areas::text[] as focus_areas,
                       s.max_contact::text as max_contact,
                       {_CAN_EDIT} as can_edit,
                       (select count(*) from session_drills sd where sd.session_id = s.id)::int
                         as drill_count,
                       (select jsonb_build_object('id', c.id, 'start_at', c.start_at)
                          from schedules c where c.session_id = s.id and c.start_at >= now()
                          order by c.start_at limit 1) as next_schedule,
                       (select jsonb_build_object('id', c.id, 'start_at', c.start_at,
                                 'going_count', (select count(*) from schedule_rsvps r
                                                 where r.schedule_id = c.id and r.status = 'going'))
                          from schedules c where c.session_id = s.id and c.start_at < now()
                          order by c.start_at desc limit 1) as last_schedule
                from training_sessions s where {where}
                order by s.updated_at desc limit 200""",
            {"team": team_id},
        ).fetchall()
    return rows


@router.post("/rebuild", response_model=RebuildOut)
def rebuild_draft(
    body: RebuildIn,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    load: Annotated[DrillLoader, Depends(get_drill_loader)],
) -> dict[str, Any]:
    """나머지 다시 만들기 on a draft: every phase is rebuilt around its locked drills.

    Nothing is saved; the app keeps editing the result and saves it when the user does.
    """
    c = body.conditions.to_engine()
    drills = load(user.claims)
    names = {d.id: d.name for d in drills}
    levels = {d.id: d.level for d in drills}
    current = [PlanItem(str(i.drill_id), i.phase, i.minutes, i.coaching_point) for i in body.items]
    meta = {str(i.drill_id): i for i in body.items}
    locked = frozenset(k for k, i in meta.items() if i.is_locked)
    items = current
    try:
        for n, phase in enumerate(PHASES):
            seed = None if body.seed is None else body.seed + n
            items = regenerate_phase(items, phase, drills, c, seed, locked=locked)
    except NoCandidatesError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=[exc.message]) from exc
    return {
        "items": [
            {
                "drill_id": it.drill_id,
                "drill_name": names.get(it.drill_id, ""),
                "drill_level": levels.get(it.drill_id),
                "phase": it.phase,
                "minutes": it.minutes,
                "coaching_point": it.coaching_point
                if it.drill_id in meta and meta[it.drill_id].coaching_point
                else None,
                "is_locked": it.drill_id in locked,
                "source": meta[it.drill_id].source if it.drill_id in meta else "generated",
            }
            for it in items
        ]
    }


@router.post("/alternatives", response_model=list[UUID])
def alternatives(
    body: AlternativesIn,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    load: Annotated[DrillLoader, Depends(get_drill_loader)],
) -> list[str]:
    """비슷한 드릴로 교체: drills that fit the same conditions and slot, most similar first."""
    if body.index >= len(body.items):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="바꿀 드릴을 찾지 못했어요"
        )
    c = body.conditions.to_engine()
    current = [PlanItem(str(i.drill_id), i.phase, i.minutes) for i in body.items]
    found = find_alternatives(current, current[body.index], load(user.claims), c, body.count)
    return [d.id for d in found]


@router.get("/{session_id}", response_model=SessionOut)
def read_session(
    session_id: UUID, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        return _read_session(conn, session_id)


@router.patch("/{session_id}", response_model=SessionOut)
def patch_session(
    session_id: UUID, body: SessionPatch, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    changes = body.model_dump(exclude_none=True)
    with db_errors(), user_tx(user.claims) as conn:
        _read_session(conn, session_id)
        if not changes:
            return _read_session(conn, session_id)
        sets = ", ".join(f"{k} = %({k})s" for k in changes)
        done = conn.execute(
            f"update training_sessions set {sets} where id = %(id)s returning id",
            {**changes, "id": session_id},
        ).fetchone()
        if done is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="만든 사람과 팀 운영진만 고칠 수 있어요"
            )
        return _read_session(conn, session_id)


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: UUID, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> Response:
    with db_errors(), user_tx(user.claims) as conn:
        _read_session(conn, session_id)
        if conn.execute(
            "select 1 from workout_logs where session_id = %s limit 1", (session_id,)
        ).fetchone():
            raise HTTPException(
                status.HTTP_409_CONFLICT, detail="기록이 남은 훈련은 지울 수 없어요"
            )
        done = conn.execute(
            "delete from training_sessions where id = %s returning id", (session_id,)
        ).fetchone()
        if done is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="만든 사람과 팀 운영진만 지울 수 있어요"
            )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{session_id}/items", response_model=SessionOut)
def replace_items(
    session_id: UUID, body: ItemsIn, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    """Edit result from the app: order, minutes, 확정(자물쇠), and where each drill came from."""
    _check_items(body.items)
    with db_errors(), user_tx(user.claims) as conn:
        _read_session(conn, session_id)  # 404 if I cannot see it
        done = conn.execute(
            "update training_sessions set updated_at = now() where id = %s returning id",
            (session_id,),
        ).fetchone()
        if done is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="만든 사람과 팀 운영진만 고칠 수 있어요"
            )
        _write_items(conn, session_id, body.items)
        return _read_session(conn, session_id)


@router.post("/{session_id}/regenerate", response_model=SessionOut)
def regenerate(
    session_id: UUID,
    body: RegenerateIn,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    load: Annotated[DrillLoader, Depends(get_drill_loader)],
) -> dict[str, Any]:
    """Rebuild one phase. Locked drills stay in their slots; only open slots are refilled."""
    drills = load(user.claims)
    with db_errors(), user_tx(user.claims) as conn:
        s = _read_session(conn, session_id)
        c = ConditionsIn(**s["conditions"]).to_engine()
        current = [
            PlanItem(str(i["drill_id"]), i["phase"], i["minutes"], i["coaching_point"])
            for i in s["items"]
        ]
        meta = {str(i["drill_id"]): i for i in s["items"]}
        locked = frozenset(k for k, i in meta.items() if i["is_locked"])
        try:
            items = regenerate_phase(current, body.phase, drills, c, body.seed, locked=locked)
        except NoCandidatesError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail=[exc.message]
            ) from exc
        new_items = [
            SavedItemIn(
                drill_id=UUID(it.drill_id),
                phase=it.phase,
                minutes=it.minutes,
                coaching_point=it.coaching_point,
                is_locked=it.drill_id in locked,
                source=meta[it.drill_id]["source"] if it.drill_id in meta else "generated",
            )
            for it in items
        ]
        done = conn.execute(
            "update training_sessions set updated_at = now() where id = %s returning id",
            (session_id,),
        ).fetchone()
        if done is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="만든 사람과 팀 운영진만 고칠 수 있어요"
            )
        _write_items(conn, session_id, new_items)
        return _read_session(conn, session_id)
