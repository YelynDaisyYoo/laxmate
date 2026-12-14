"""Loading drills from Postgres into engine form."""

from collections.abc import Callable
from typing import Any

from app.db import user_tx
from app.engine.types import EngineDrill

# Reviewed drills only (RLS also enforces this), with skill names attached.
DRILLS_SQL = """
select d.id::text as id, d.name, d.min_players, d.max_players, d.default_minutes,
       d.difficulty::text as difficulty, d.contact_level::text as contact_level,
       d.requires_goalie, d.goals_required, d.balls_required, d.space_required,
       d.gender_scope::text as gender_scope, d.format::text as format, d.is_reviewed,
       coalesce(d.base_drill_id, d.id)::text as family,
       d.area::text as area, d.hand::text as hand, d.level,
       coalesce(array_agg(s.name order by s.id) filter (where s.id is not null), '{}') as skills
from drills d
left join drill_skills ds on ds.drill_id = d.id
left join skills s on s.id = ds.skill_id
where d.is_reviewed
group by d.id
"""

DrillLoader = Callable[[dict[str, Any]], list[EngineDrill]]


def row_to_drill(row: dict[str, Any]) -> EngineDrill:
    return EngineDrill(
        id=row["id"],
        name=row["name"],
        skills=tuple(row["skills"]),
        min_players=row["min_players"],
        max_players=row["max_players"],
        default_minutes=row["default_minutes"],
        difficulty=row["difficulty"],
        contact_level=row["contact_level"],
        requires_goalie=row["requires_goalie"],
        goals_required=row["goals_required"],
        balls_required=row["balls_required"],
        space_required=row["space_required"],
        gender_scope=row["gender_scope"],
        format=row["format"],
        is_reviewed=row["is_reviewed"],
        family=row.get("family"),
        area=row.get("area"),
        hand=row.get("hand"),
        level=row.get("level"),
    )


def load_drills(claims: dict[str, Any]) -> list[EngineDrill]:
    with user_tx(claims) as conn:
        return [row_to_drill(r) for r in conn.execute(DRILLS_SQL).fetchall()]


def get_drill_loader() -> DrillLoader:
    return load_drills
