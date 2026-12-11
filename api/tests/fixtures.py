"""Real v1 seed drills in engine form (id = seed key), plus two standard condition sets."""

import json
from pathlib import Path

from app.engine.types import Conditions, EngineDrill

_seed = json.loads((Path(__file__).parent / "data" / "seed-data.json").read_text(encoding="utf-8"))

seed_drills: list[EngineDrill] = [
    EngineDrill(
        id=d["key"],
        name=d["name"],
        skills=tuple(d["skills"]),
        min_players=d["min_players"],
        max_players=d["max_players"],
        default_minutes=d["default_minutes"],
        difficulty=d["difficulty"],
        contact_level=d["contact_level"],
        requires_goalie=d["requires_goalie"],
        goals_required=d["goals_required"],
        balls_required=d["balls_required"],
        space_required=d["space_required"],
    )
    for d in _seed["drills"]
]
skill_names: list[str] = [s["name"] for s in _seed["skills"]]
by_id = {d.id: d for d in seed_drills}

team_conditions = Conditions(
    gender_mode="women",
    session_type="team",
    player_count=12,
    total_minutes=90,
    goals_available=2,
    balls_available=20,
    space="full",
    has_goalie=True,
    target_skills=("슈팅",),
    experience="advanced",
)

solo_conditions = Conditions(
    gender_mode="men",
    session_type="individual",
    player_count=1,
    total_minutes=45,
    goals_available=0,
    balls_available=5,
    space="small",
    has_goalie=False,
    target_skills=("스틱워크",),
    experience="beginner",
)
