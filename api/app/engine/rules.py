"""Rule-based drill filtering and condition validation (ported from v1 rules.ts)."""

from typing import Literal

from app.engine.types import (
    AREAS,
    Conditions,
    ContactLevel,
    Difficulty,
    EngineDrill,
    Experience,
    GenderMode,
    SpaceSize,
)

WARMUP_SKILL = "워밍업"
COOLDOWN_SKILL = "쿨다운"
MIN_DRILL_MINUTES = 2
MAX_TARGET_SKILLS = 3
MAX_FOCUS_AREAS = 2

# Share of total time per phase; main gets the rest. Game only when game drills fit.
PHASE_RATIO = {"warmup": 0.15, "game": 0.25, "cooldown": 0.10}
GAME_AREA = "game"

DIFFICULTY_RANK: dict[Experience, int] = {
    "novice": 0,
    "beginner": 0,
    "intermediate": 1,
    "advanced": 2,
}
# Drill level (1..5) that suits each experience best; ranking prefers drills near it.
IDEAL_LEVEL: dict[Experience, int] = {"novice": 1, "beginner": 2, "intermediate": 3, "advanced": 4}
SPACE_RANK: dict[SpaceSize, int] = {"small": 0, "half": 1, "full": 2}
CONTACT_RANK: dict[ContactLevel, int] = {"none": 0, "limited": 1, "full": 2}

# Highest contact level allowed per session gender. Mixed sessions use no-contact drills only.
# If the Sixes rules say otherwise, change this table only.
MAX_CONTACT: dict[GenderMode, ContactLevel] = {"men": "full", "women": "limited", "mixed": "none"}

ExclusionReason = Literal[
    "not_reviewed",
    "format",
    "gender",
    "players",
    "goalie",
    "goals",
    "balls",
    "space",
    "difficulty",
    "contact",
    "hand",
]


def difficulty_rank(d: Difficulty | Experience) -> int:
    return DIFFICULTY_RANK[d]


def level_gap(drill: EngineDrill, experience: Experience) -> int:
    """How far a drill is from the player's level (v2 levels when known, else v1 bands)."""
    if drill.level is not None:
        return abs(drill.level - IDEAL_LEVEL[experience])
    return abs(DIFFICULTY_RANK[drill.difficulty] - DIFFICULTY_RANK[experience])


def is_game(d: EngineDrill) -> bool:
    return d.area == GAME_AREA


def check_drill(drill: EngineDrill, c: Conditions) -> ExclusionReason | None:
    """First rule the drill breaks, or None if it fits the conditions."""
    if not drill.is_reviewed:
        return "not_reviewed"
    if drill.format != c.format:
        return "format"
    if drill.gender_scope != "common" and (
        c.gender_mode == "mixed" or drill.gender_scope != c.gender_mode
    ):
        return "gender"
    if not (drill.min_players <= c.player_count <= drill.max_players):
        return "players"
    if drill.requires_goalie and not c.has_goalie:
        return "goalie"
    if drill.goals_required > c.goals_available:
        return "goals"
    if drill.balls_required > c.balls_available:
        return "balls"
    if SPACE_RANK[drill.space_required] > SPACE_RANK[c.space]:
        return "space"
    if DIFFICULTY_RANK[drill.difficulty] > DIFFICULTY_RANK[c.experience]:
        return "difficulty"
    if CONTACT_RANK[drill.contact_level] > CONTACT_RANK[allowed_contact(c)]:
        return "contact"
    # Hand variants: the dominant hand's version always; the other hand's only when asked.
    if drill.hand is not None and drill.hand != c.dominant_hand and not c.include_weak_hand:
        return "hand"
    return None


def allowed_contact(c: Conditions) -> ContactLevel:
    """The lower of the league rule and what the form asked for."""
    rule = MAX_CONTACT[c.gender_mode]
    if c.max_contact is None:
        return rule
    return rule if CONTACT_RANK[rule] <= CONTACT_RANK[c.max_contact] else c.max_contact


def filter_drills(drills: list[EngineDrill], c: Conditions) -> list[EngineDrill]:
    return [d for d in drills if check_drill(d, c) is None]


def is_warmup(d: EngineDrill) -> bool:
    return WARMUP_SKILL in d.skills


def is_cooldown(d: EngineDrill) -> bool:
    return COOLDOWN_SKILL in d.skills


def validate_conditions(c: Conditions) -> list[str]:
    """Range checks on the form input. Returns user-facing error messages."""
    errors: list[str] = []
    if not 1 <= c.player_count <= 30:
        errors.append("인원은 1~30명 사이로 입력해 주세요.")
    if c.session_type == "individual" and c.player_count != 1:
        errors.append("개인 훈련은 인원이 1명으로 고정돼요.")
    if not 15 <= c.total_minutes <= 180:
        errors.append("총 시간은 15~180분 사이로 입력해 주세요.")
    if not 0 <= c.goals_available <= 10:
        errors.append("골대 수를 확인해 주세요.")
    if not 0 <= c.balls_available <= 200:
        errors.append("공 개수를 확인해 주세요.")
    if len(c.target_skills) > MAX_TARGET_SKILLS or len(set(c.target_skills)) != len(
        c.target_skills
    ):
        errors.append(f"집중할 기술은 {MAX_TARGET_SKILLS}개까지 선택할 수 있어요.")
    if len(c.focus_areas) > MAX_FOCUS_AREAS or len(set(c.focus_areas)) != len(c.focus_areas):
        errors.append(f"집중 영역은 {MAX_FOCUS_AREAS}개까지 선택할 수 있어요.")
    if any(a not in AREAS for a in c.focus_areas):
        errors.append("모르는 집중 영역이 있어요.")
    if c.session_type == "individual" and c.gender_mode == "mixed":
        errors.append("개인 훈련은 혼성으로 선택할 수 없어요.")
    return errors
