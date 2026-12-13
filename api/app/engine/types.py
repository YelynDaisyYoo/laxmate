"""Shared types for the session engine. No database or web framework imports,
so every rule here can be unit-tested on its own."""

from dataclasses import dataclass, field
from typing import Literal

Difficulty = Literal["beginner", "intermediate", "advanced"]
ContactLevel = Literal["none", "limited", "full"]
GenderMode = Literal["men", "women", "mixed"]
GenderScope = Literal["common", "men", "women"]
SessionType = Literal["individual", "team"]
SpaceSize = Literal["small", "half", "full"]
Phase = Literal["warmup", "main", "cooldown"]
Format = Literal["sixes", "field"]

PHASES: tuple[Phase, ...] = ("warmup", "main", "cooldown")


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
    experience: Difficulty
    target_skills: tuple[str, ...] = ()
    format: Format = "sixes"


@dataclass
class PlanItem:
    drill_id: str
    phase: Phase
    minutes: int
    coaching_point: str | None = None


PhaseBudgets = dict[Phase, int]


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
