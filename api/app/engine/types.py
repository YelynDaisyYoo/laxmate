"""Shared types for the session engine. No database or web framework imports,
so every rule here can be unit-tested on its own."""

from dataclasses import dataclass, field
from typing import Literal

Difficulty = Literal["beginner", "intermediate", "advanced"]
# Player experience has one more step below beginner (입문). Drills never carry it.
Experience = Literal["novice", "beginner", "intermediate", "advanced"]
ContactLevel = Literal["none", "limited", "full"]
GenderMode = Literal["men", "women", "mixed"]
GenderScope = Literal["common", "men", "women"]
SessionType = Literal["individual", "team"]
SpaceSize = Literal["small", "half", "full"]
Phase = Literal["warmup", "main", "game", "cooldown"]
Format = Literal["sixes", "field"]
Hand = Literal["right", "left"]
Area = Literal[
    "fundamentals",
    "offense",
    "defense",
    "agility",
    "clear",
    "ride",
    "goalie",
    "game",
    "warmup_recovery",
    "draw_faceoff",
]
AREAS: tuple[Area, ...] = (
    "fundamentals",
    "offense",
    "defense",
    "agility",
    "clear",
    "ride",
    "goalie",
    "game",
    "warmup_recovery",
    "draw_faceoff",
)

PHASES: tuple[Phase, ...] = ("warmup", "main", "game", "cooldown")
# 게임 구간은 게임형 드릴이 조건에 맞을 때만 생긴다(개인 훈련 등에는 없음).
REQUIRED_PHASES: tuple[Phase, ...] = ("warmup", "main", "cooldown")


@dataclass(frozen=True)
class EngineDrill:
    id: str
    name: str
    skills: tuple[str, ...]
    min_players: int
    max_players: int
    default_minutes: int
    difficulty: Difficulty
    contact_level: ContactLevel
    requires_goalie: bool
    goals_required: int
    balls_required: int
    space_required: SpaceSize
    gender_scope: GenderScope = "common"
    format: Format = "sixes"
    is_reviewed: bool = True
    # Variants (easy/hard/left hand) share their base drill's id here, so one session
    # never holds a drill together with its own variant.
    family: str | None = None
    area: Area | None = None
    # right/left for hand-specific variants; None when either hand works
    hand: Hand | None = None
    # 1..5 from the v2 drill model; None for drills that only carry `difficulty`
    level: int | None = None

    @property
    def family_key(self) -> str:
        return self.family or self.id


@dataclass(frozen=True)
class Conditions:
    """Training conditions from the session form, plus the player's experience."""

    gender_mode: GenderMode
    session_type: SessionType
    player_count: int
    total_minutes: int
    goals_available: int
    balls_available: int
    space: SpaceSize
    has_goalie: bool
    experience: Experience
    target_skills: tuple[str, ...] = ()
    format: Format = "sixes"
    # v2 form: up to two drill areas to focus on, the most contact wanted (never above the
    # league's rule), and whether to add weak-hand drills for the player's dominant hand.
    focus_areas: tuple[Area, ...] = ()
    max_contact: ContactLevel | None = None
    include_weak_hand: bool = False
    dominant_hand: Hand = "right"

    @property
    def weak_hand(self) -> Hand:
        return "left" if self.dominant_hand == "right" else "right"


@dataclass
class PlanItem:
    drill_id: str
    phase: Phase
    minutes: int
    coaching_point: str | None = None


PhaseBudgets = dict[Phase, int]


def active_phases(budgets: PhaseBudgets) -> list[Phase]:
    """Phases this session has, in order (game only when it got minutes)."""
    return [p for p in PHASES if budgets.get(p, 0) > 0]


@dataclass
class ComposeResult:
    items: list[PlanItem]
    budgets: PhaseBudgets
    # Phases that were short of candidates and got stretched; the LLM may improve these.
    shortage: list[Phase] = field(default_factory=list)
    # Candidate drill ids per phase, used to validate LLM answers.
    pools: dict[Phase, list[str]] = field(default_factory=dict)


class NoCandidatesError(Exception):
    def __init__(
        self,
        message: str = "조건을 만족하는 드릴이 없어요. 인원·장비·공간 조건을 완화해 보세요.",
    ) -> None:
        super().__init__(message)
        self.message = message
