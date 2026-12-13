from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.drills import DrillLoader, get_drill_loader
from app.engine.compose import compose_session, regenerate_phase, validate_edit
from app.engine.rules import validate_conditions
from app.engine.types import PHASES, Conditions, NoCandidatesError, PlanItem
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
    experience: Literal["beginner", "intermediate", "advanced"]
    target_skills: list[str] = Field(default_factory=list)
    format: Literal["sixes", "field"] = "sixes"


class GenerateIn(BaseModel):
    conditions: ConditionsIn
    seed: int | None = None
    use_llm: bool = True


class PlanItemOut(BaseModel):
    drill_id: str
    drill_name: str
    phase: Literal["warmup", "main", "cooldown"]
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
    c = Conditions(
        **{**body.conditions.model_dump(), "target_skills": tuple(body.conditions.target_skills)}
    )
    errors = validate_conditions(c)
    if errors:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=errors)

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
    return GenerateOut(
        items=[
            PlanItemOut(
                drill_id=it.drill_id,
                drill_name=names.get(it.drill_id, ""),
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
    phase: Literal["warmup", "main", "cooldown"]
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
    phase: Literal["warmup", "main", "cooldown"]
    seed: int | None = None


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


def _read_session(conn: Any, session_id: UUID) -> dict[str, Any]:
    s = conn.execute(
        """select s.*, coalesce(array(select k.name from skills k
                                     where k.id = any(s.target_skill_ids) order by k.id), '{}')
                    as target_skills
           from training_sessions s where s.id = %s""",
        (session_id,),
    ).fetchone()
    if s is None:
        raise not_found("훈련")
    s["items"] = conn.execute(
        """select sd.drill_id, d.name as drill_name, sd.phase, sd.minutes, sd.coaching_point,
                  sd.is_locked, sd.source, sd.order_index
           from session_drills sd join drills d on d.id = sd.drill_id
           where sd.session_id = %s order by sd.order_index""",
        (session_id,),
    ).fetchall()
    return s


@router.post("", status_code=status.HTTP_201_CREATED)
def save_session(
    body: SaveIn, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    _check_items(body.items)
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
                 target_skill_id, target_skill_ids, format, generated_by, status)
               values (auth.uid(), %s, %s, %s::gender_mode, %s::session_type, %s, %s, %s, %s, %s,
                       %s, %s, %s, %s::lax_format, %s::generated_by, 'saved')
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
            ),
        ).fetchone()
        _write_items(conn, row["id"], body.items)
        return _read_session(conn, row["id"])


@router.get("/{session_id}")
def read_session(
    session_id: UUID, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        return _read_session(conn, session_id)


@router.put("/{session_id}/items")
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


@router.post("/{session_id}/regenerate")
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
        prof = conn.execute("select experience from profiles where id = auth.uid()").fetchone()
        c = Conditions(
            gender_mode=s["gender_mode"],
            session_type=s["session_type"],
            player_count=s["player_count"],
            total_minutes=s["total_minutes"],
            goals_available=s["goals_available"],
            balls_available=s["balls_available"],
            space=s["space"] or "full",
            has_goalie=s["has_goalie"],
            experience=(prof or {}).get("experience") or "beginner",
            target_skills=tuple(s["target_skills"]),
            format=s["format"],
        )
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
