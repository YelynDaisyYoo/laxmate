"""Drill library: the full list (filtered in the app), one drill's detail, and saved drills.

The list returns every reviewed drill in a compact form. 300 rows are small enough to send
at once, so search and filters run in the app without a round trip (and work offline later).
"""

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.engine.types import Area
from app.errors import db_errors, not_found

router = APIRouter(prefix="/drills", tags=["drills"])
User = Annotated[CurrentUser, Depends(get_current_user)]

Stage = Literal["easy", "standard", "hard"]
HandOut = Literal["right", "left"]
Contact = Literal["none", "limited", "full"]
Space = Literal["small", "half", "full"]
Scope = Literal["common", "men", "women"]


class DrillCard(BaseModel):
    id: UUID
    slug: str | None
    name: str
    # Korean name shown under the English one ("골리 5초 재개 → 아웃렛 패스")
    name_ko: str | None
    purpose: str | None
    area: Area | None
    level: int | None
    stage: Stage
    hand: HandOut | None
    base_drill_id: UUID | None
    min_players: int
    max_players: int
    default_minutes: int
    contact_level: Contact
    requires_goalie: bool
    space_required: Space
    gender_scope: Scope
    skills: list[str]
    saved: bool


class FamilyMember(BaseModel):
    id: UUID
    name: str
    name_ko: str | None
    stage: Stage
    hand: HandOut | None
    # for easy/hard versions: what changes ("라이드 없이 패스만 연습")
    note: str | None


class LinkedDrill(BaseModel):
    id: UUID
    name: str
    name_ko: str | None
    purpose: str | None
    default_minutes: int
    level: int | None


class ThemeSource(BaseModel):
    country: str
    org: str
    title: str
    url: str


class ThemeOut(BaseModel):
    key: str
    name: str
    description: str
    sources: list[ThemeSource]


class StepOut(BaseModel):
    title: str | None
    text: str


class DrillDetail(DrillCard):
    setup: str | None
    steps: list[StepOut]
    coaching_points: list[str]
    common_mistakes: list[str]
    cautions: str | None
    equipment: list[str]
    goals_required: int
    balls_required: int
    animation: dict[str, Any] | None
    family: list[FamilyMember]
    easier: list[LinkedDrill]
    harder: list[LinkedDrill]
    # Drills linked as pairs_with; when there are none, other drills from the same area
    # that share a skill, so the detail page still has a next step.
    related: list[LinkedDrill]
    related_kind: Literal["pairs_with", "same_area"]
    themes: list[ThemeOut]


_CARD = """
select d.id, d.slug, d.name, d.name_ko, d.purpose, d.area::text as area, d.level,
       d.stage::text as stage,
       d.hand::text as hand, d.base_drill_id, d.min_players, d.max_players, d.default_minutes,
       d.contact_level::text as contact_level, d.requires_goalie,
       coalesce(d.space_required, 'full') as space_required, d.gender_scope::text as gender_scope,
       coalesce(array(select s.name from drill_skills ds join skills s on s.id = ds.skill_id
                      where ds.drill_id = d.id order by s.id), '{}') as skills,
       exists (select 1 from saved_drills sd
               where sd.drill_id = d.id and sd.user_id = auth.uid()) as saved
"""

_LINKED = "d.id, d.name, d.name_ko, d.purpose, d.default_minutes, d.level"


def _steps(value: Any) -> list[dict[str, str | None]]:
    """Steps are strings, or {"title", "text"} once a short title was written for them."""
    out: list[dict[str, str | None]] = []
    for v in value or []:
        if isinstance(v, str):
            out.append({"title": None, "text": v})
        elif isinstance(v, dict) and (v.get("text") or v.get("description")):
            out.append(
                {
                    "title": v.get("title") or None,
                    "text": str(v.get("text") or v.get("description")),
                }
            )
    return out


def _texts(value: Any) -> list[str]:
    """steps / coaching_points are JSON arrays of strings (v1 steps may hold objects)."""
    out: list[str] = []
    for v in value or []:
        if isinstance(v, str):
            out.append(v)
        elif isinstance(v, dict):
            text = v.get("text") or v.get("description") or v.get("title")
            if text:
                out.append(str(text))
    return out


@router.get("", response_model=list[DrillCard])
def list_drills(user: User) -> list[dict[str, Any]]:
    """Every reviewed drill (RLS hides the rest), base drills first, then by name."""
    with user_tx(user.claims) as conn:
        return conn.execute(
            _CARD
            + """ from drills d where d.is_reviewed
                  order by (d.base_drill_id is not null), d.area nulls last, d.level, d.name"""
        ).fetchall()


@router.get("/saved", response_model=list[UUID])
def saved_ids(user: User) -> list[UUID]:
    with user_tx(user.claims) as conn:
        rows = conn.execute(
            "select drill_id from saved_drills where user_id = auth.uid() order by created_at desc"
        ).fetchall()
    return [r["drill_id"] for r in rows]


@router.get("/{drill_id}", response_model=DrillDetail)
def read_drill(drill_id: UUID, user: User) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        row = conn.execute(
            _CARD
            + """, d.setup, d.steps, d.coaching_points, d.common_mistakes, d.cautions,
                   d.equipment, d.goals_required, d.balls_required, d.animation, d.theme_keys,
                   coalesce(d.base_drill_id, d.id) as family_id
                 from drills d where d.id = %s and d.is_reviewed""",
            (drill_id,),
        ).fetchone()
        if row is None:
            raise not_found("드릴")
        family = conn.execute(
            """select id, name, name_ko, stage::text as stage, hand::text as hand,
                      case when stage <> 'standard'
                           then coalesce(steps->0->>'text', steps->>0) end as note
               from drills
               where is_reviewed and (id = %(f)s or base_drill_id = %(f)s)
               order by case stage when 'easy' then 0 when 'standard' then 1 else 2 end,
                        hand nulls first""",
            {"f": row["family_id"]},
        ).fetchall()
        links = conn.execute(
            f"""select l.kind::text as kind, {_LINKED} from drill_links l
                join drills d on d.id = l.linked_id
                where l.drill_id = %s and d.is_reviewed order by d.level, d.name""",
            (drill_id,),
        ).fetchall()
        related = [r for r in links if r["kind"] == "pairs_with"]
        related_kind = "pairs_with"
        if not related and row["area"]:
            related_kind = "same_area"
            related = conn.execute(
                f"""select {_LINKED} from drills d
                    where d.is_reviewed and d.base_drill_id is null and d.area = %s::drill_area
                      and d.id <> %s
                      and exists (select 1 from drill_skills a join drill_skills b
                                  on a.skill_id = b.skill_id
                                  where a.drill_id = d.id and b.drill_id = %s)
                    order by cardinality(array(select unnest(d.theme_keys)
                                               intersect select unnest(%s::text[]))) desc,
                             abs(coalesce(d.level, 3) - coalesce(%s, 3)), d.name
                    limit 3""",
                (row["area"], row["family_id"], drill_id, row["theme_keys"], row["level"]),
            ).fetchall()
        themes = conn.execute(
            """select t.key, t.name, t.description,
                      coalesce(jsonb_agg(jsonb_build_object('country', s.country, 'org', s.org,
                                                            'title', s.title, 'url', s.url)
                                         order by s.country, s.org)
                               filter (where s.key is not null), '[]') as sources
               from drill_themes t
               left join drill_theme_sources ts on ts.theme_key = t.key
               left join drill_sources s on s.key = ts.source_key
               where t.key = any(%s) group by t.key order by array_position(%s, t.key)""",
            (row["theme_keys"], row["theme_keys"]),
        ).fetchall()

    return {
        **row,
        "steps": _steps(row["steps"]),
        "coaching_points": _texts(row["coaching_points"]),
        "common_mistakes": _texts(row["common_mistakes"]),
        "family": family,
        "easier": [r for r in links if r["kind"] == "easier"],
        "harder": [r for r in links if r["kind"] == "harder"],
        "related": related,
        "related_kind": related_kind,
        "themes": themes,
    }


@router.put("/{drill_id}/save", status_code=status.HTTP_204_NO_CONTENT)
def save_drill(drill_id: UUID, user: User) -> Response:
    with db_errors(), user_tx(user.claims) as conn:
        if conn.execute("select 1 from drills where id = %s", (drill_id,)).fetchone() is None:
            raise not_found("드릴")
        conn.execute(
            """insert into saved_drills (user_id, drill_id) values (auth.uid(), %s)
               on conflict do nothing""",
            (drill_id,),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{drill_id}/save", status_code=status.HTTP_204_NO_CONTENT)
def unsave_drill(drill_id: UUID, user: User) -> Response:
    with db_errors(), user_tx(user.claims) as conn:
        conn.execute(
            "delete from saved_drills where user_id = auth.uid() and drill_id = %s", (drill_id,)
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
