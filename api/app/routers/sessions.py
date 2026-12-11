from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.drills import DrillLoader, get_drill_loader
from app.engine.compose import compose_session
from app.engine.rules import validate_conditions
from app.engine.types import Conditions, NoCandidatesError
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
