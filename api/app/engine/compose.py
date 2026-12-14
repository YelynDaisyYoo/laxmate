"""Session composition, time allocation, partial regeneration and alternatives
(ported from v1 compose.ts). Same seed gives the same session."""

import math
import time
from collections.abc import Callable

from app.engine.rules import (
    COOLDOWN_SKILL,
    MIN_DRILL_MINUTES,
    PHASE_RATIO,
    WARMUP_SKILL,
    difficulty_rank,
    filter_drills,
    is_cooldown,
    is_game,
    is_warmup,
    level_gap,
)
from app.engine.types import (
    PHASES,
    REQUIRED_PHASES,
    ComposeResult,
    Conditions,
    EngineDrill,
    NoCandidatesError,
    Phase,
    PhaseBudgets,
    PlanItem,
)

_M32 = 0xFFFFFFFF


def _imul(a: int, b: int) -> int:
    return (a * b) & _M32


def seeded_random(seed: int) -> Callable[[], float]:
    """mulberry32, bit-for-bit the same as the v1 TypeScript version."""
    state = seed & _M32

    def next_value() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & _M32
        t = state
        t = _imul(t ^ (t >> 15), t | 1)
        t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & _M32)) & _M32
        return ((t ^ (t >> 14)) & _M32) / 4294967296

    return next_value


def default_seed() -> int:
    return time.time_ns() // 1_000_000


def _js_round(x: float) -> int:
    """Math.round: halves go up (Python's round() goes to even)."""
    return math.floor(x + 0.5)


def phase_budgets(total_minutes: int, with_game: bool = False) -> PhaseBudgets:
    warmup = max(3, _js_round(total_minutes * PHASE_RATIO["warmup"]))
    cooldown = max(MIN_DRILL_MINUTES, _js_round(total_minutes * PHASE_RATIO["cooldown"]))
    game = _js_round(total_minutes * PHASE_RATIO["game"]) if with_game else 0
    # A game slot shorter than a real game is not worth it: give the time to main instead.
    if game < 8:
        game = 0
    main = total_minutes - warmup - cooldown - game
    budgets: PhaseBudgets = {"warmup": warmup, "main": main, "cooldown": cooldown}
    if game:
        budgets["game"] = game
    return budgets


def build_pools(candidates: list[EngineDrill]) -> dict[Phase, list[EngineDrill]]:
    """Split candidates by phase. Warm-up and cool-down drills never go into main;
    game-type drills form their own phase."""
    core = [d for d in candidates if not is_warmup(d) and not is_cooldown(d)]
    return {
        "warmup": [d for d in candidates if is_warmup(d)],
        "main": [d for d in core if not is_game(d)],
        "game": [d for d in core if is_game(d)],
        "cooldown": [d for d in candidates if is_cooldown(d)],
    }


def _rank_pool(
    pool: list[EngineDrill], c: Conditions, phase: Phase, random: Callable[[], float]
) -> list[EngineDrill]:
    keyed = []
    for d in pool:
        # In main, drills in a focus area go first, then those covering more target skills.
        target = 0
        if phase == "main":
            target = -sum(1 for s in c.target_skills if s in d.skills)
            if d.area is not None and d.area in c.focus_areas:
                target -= 10
        gap = level_gap(d, c.experience)
        keyed.append((target, gap, random(), d))
    keyed.sort(key=lambda k: (k[0], k[1], k[2]))
    return [k[3] for k in keyed]


def fill_phase(
    ranked: list[EngineDrill], phase: Phase, budget: int, used: set[str]
) -> tuple[list[PlanItem], bool]:
    """Fill a phase's minutes with drills at their default length. Returns (items, shortage)."""
    items: list[PlanItem] = []
    remaining = budget
    for d in ranked:
        if remaining <= 0:
            break
        if d.id in used or d.family_key in used:
            continue
        minutes = min(d.default_minutes, remaining)
        # Leftover shorter than a drill's minimum goes to this drill.
        if 0 < remaining - minutes < MIN_DRILL_MINUTES:
            minutes = remaining
        items.append(PlanItem(drill_id=d.id, phase=phase, minutes=minutes))
        used.add(d.id)
        used.add(d.family_key)
        remaining -= minutes
    shortage = False
    if remaining > 0 and items:
        # Not enough candidates: spread the leftover over the chosen drills.
        shortage = True
        each = remaining // len(items)
        for it in items:
            it.minutes += each
        items[-1].minutes += remaining - each * len(items)
    if phase == "main" and budget >= 20 and len(items) < 2:
        shortage = True
    return items, shortage


def ensure_weak_hand(
    items: list[PlanItem],
    ranked: list[EngineDrill],
    c: Conditions,
    used: set[str],
    drills: list[EngineDrill],
) -> list[PlanItem]:
    """With 약한 손 포함 on, main holds at least one weak-hand drill when one fits.

    The last-ranked main drill gives its slot (and minutes) to the best weak-hand drill.
    """
    by_id = {d.id: d for d in drills}
    if any(by_id.get(it.drill_id) and by_id[it.drill_id].hand == c.weak_hand for it in items):
        return items
    if not items:
        return items
    out = items[-1]
    out_family = by_id[out.drill_id].family_key if out.drill_id in by_id else out.drill_id
    for d in ranked:
        if d.hand != c.weak_hand or d.id == out.drill_id:
            continue
        # The outgoing drill frees its own family; any other family already in use stays out.
        if d.id in used or (d.family_key in used and d.family_key != out_family):
            continue
        used.discard(out.drill_id)
        used.add(d.id)
        used.add(d.family_key)
        return [*items[:-1], PlanItem(drill_id=d.id, phase="main", minutes=out.minutes)]
    return items


_CONTACT_ORDER = {"none": 0, "limited": 1, "full": 2}


def order_progression(items: list[PlanItem], drills: list[EngineDrill]) -> list[PlanItem]:
    """Main phase order: easy, no-contact drills first, then harder and competitive ones."""
    by_id = {d.id: d for d in drills}

    def score(it: PlanItem) -> int:
        d = by_id.get(it.drill_id)
        if d is None:
            return 0
        return (
            difficulty_rank(d.difficulty) * 10
            + _CONTACT_ORDER[d.contact_level] * 3
            + (1 if d.min_players > 4 else 0)
        )

    return sorted(items, key=score)


def _no_contact_fallback(main_pool: list[EngineDrill]) -> list[EngineDrill]:
    return sorted(
        (d for d in main_pool if d.contact_level == "none"),
        key=lambda d: (difficulty_rank(d.difficulty), d.default_minutes),
    )


def compose_session(
    drills: list[EngineDrill], c: Conditions, seed: int | None = None
) -> ComposeResult:
    """Build a session from the rules alone."""
    random = seeded_random(default_seed() if seed is None else seed)
    pools = build_pools(filter_drills(drills, c))
    if not pools["main"]:
        raise NoCandidatesError()

    budgets = phase_budgets(c.total_minutes, with_game=bool(pools["game"]))
    used: set[str] = set()
    shortage: list[Phase] = []
    by_phase: dict[Phase, list[PlanItem]] = {}

    # Fix warm-up and cool-down first so their fallbacks don't clash with main.
    order: list[Phase] = ["warmup", "cooldown", "game", "main"]
    for phase in [p for p in order if p in budgets]:
        pool = pools[phase]
        if not pool and phase != "main":
            pool = _no_contact_fallback(pools["main"])
            shortage.append(phase)
        ranked = _rank_pool(pool, c, phase, random)
        items, short = fill_phase(ranked, phase, budgets[phase], used)
        if not items and phase == "game":
            # No game drill fits after all: its minutes go back to main.
            budgets["main"] += budgets.pop("game")
            continue
        if not items:
            raise NoCandidatesError()
        if short and phase not in shortage:
            shortage.append(phase)
        if phase == "main" and c.include_weak_hand:
            items = ensure_weak_hand(items, ranked, c, used, drills)
        by_phase[phase] = order_progression(items, drills) if phase == "main" else items

    def pool_ids(phase: Phase) -> list[str]:
        pool = pools[phase] or _no_contact_fallback(pools["main"])
        return [d.id for d in pool]

    out_pools: dict[Phase, list[str]] = {
        "warmup": pool_ids("warmup"),
        "main": [d.id for d in pools["main"]],
        "cooldown": pool_ids("cooldown"),
    }
    if "game" in budgets:
        out_pools["game"] = [d.id for d in pools["game"]]
    return ComposeResult(
        items=[it for p in PHASES for it in by_phase.get(p, [])],
        budgets=budgets,
        shortage=shortage,
        pools=out_pools,
    )


def regenerate_phase(
    current: list[PlanItem],
    phase: Phase,
    drills: list[EngineDrill],
    c: Conditions,
    seed: int | None = None,
    locked: frozenset[str] = frozenset(),
) -> list[PlanItem]:
    """Rebuild one phase; the other phases stay as they are and are never duplicated.

    Locked drills (확정) in the rebuilt phase stay in the same slot with the same minutes;
    only the unlocked slots are refilled.
    """
    random = seeded_random(default_seed() if seed is None else seed)
    pools = build_pools(filter_drills(drills, c))
    pool = pools[phase] or [d for d in pools["main"] if d.contact_level == "none"]
    if phase == "game" and not any(it.phase == "game" for it in current):
        return list(current)  # this session has no game phase

    keep = [it for it in current if it.phase != phase]
    in_phase = [it for it in current if it.phase == phase]
    pinned = [it for it in in_phase if it.drill_id in locked]
    family_of = {d.id: d.family_key for d in drills}
    held = keep + pinned
    used = {it.drill_id for it in held} | {family_of.get(it.drill_id, it.drill_id) for it in held}
    budget = (
        sum(it.minutes for it in in_phase) or phase_budgets(c.total_minutes).get(phase, 0)
    ) - sum(it.minutes for it in pinned)

    ranked = _rank_pool(pool, c, phase, random)
    # Prefer a different line-up: push the drills already in this phase to the back.
    previous = {it.drill_id for it in current if it.phase == phase}
    ranked.sort(key=lambda d: d.id in previous)

    if budget <= 0:
        # Every drill in this phase is locked: nothing to rebuild.
        return list(current)
    filled, _ = fill_phase(ranked, phase, budget, used)
    if not filled:
        raise NoCandidatesError("이 구간에 다시 넣을 수 있는 드릴이 없어요.")
    if pinned:
        # Locked drills keep their slots; new drills fill the open slots in order.
        new_iter = iter(order_progression(filled, drills) if phase == "main" else filled)
        items = []
        for it in in_phase:
            if it.drill_id in locked:
                items.append(it)
            else:
                nxt = next(new_iter, None)
                if nxt is not None:
                    items.append(nxt)
        items.extend(new_iter)
    else:
        items = order_progression(filled, drills) if phase == "main" else filled
    return [
        it for p in PHASES for it in (items if p == phase else [k for k in keep if k.phase == p])
    ]


def find_alternatives(
    current: list[PlanItem],
    target: PlanItem,
    drills: list[EngineDrill],
    c: Conditions,
    count: int = 3,
) -> list[EngineDrill]:
    """Drills that can replace `target` under the same conditions (3 by default)."""
    pools = build_pools(filter_drills(drills, c))
    pool = pools[target.phase] or [d for d in pools["main"] if d.contact_level == "none"]
    in_plan = {it.drill_id for it in current}
    original = next((d for d in drills if d.id == target.drill_id), None)

    def overlap(d: EngineDrill) -> int:
        if original is None:
            return 0
        return sum(
            1 for s in d.skills if s not in (WARMUP_SKILL, COOLDOWN_SKILL) and s in original.skills
        )

    # Other drills' families stay out; the target's own easier/harder/left-hand versions are fine.
    family_of = {d.id: d.family_key for d in drills}
    other_families = {
        family_of.get(it.drill_id, it.drill_id) for it in current if it.drill_id != target.drill_id
    }
    options = [d for d in pool if d.id not in in_plan and d.family_key not in other_families]
    options.sort(key=lambda d: (-overlap(d), abs(d.default_minutes - target.minutes)))
    return options[:count]


def summarize(items: list[PlanItem]) -> dict[str, int]:
    total = {"warmup": 0, "main": 0, "game": 0, "cooldown": 0, "total": 0}
    for it in items:
        total[it.phase] += it.minutes
        total["total"] += it.minutes
    return total


def validate_edit(items: list[PlanItem]) -> list[str]:
    """Edited session rules: each phase non-empty, drills ≥ 2 minutes, no duplicates."""
    errors: list[str] = []
    for phase in REQUIRED_PHASES:
        if not any(it.phase == phase for it in items):
            errors.append("워밍업·메인·쿨다운에 드릴이 하나 이상 있어야 해요.")
    if any(it.minutes < MIN_DRILL_MINUTES for it in items):
        errors.append(f"드릴 시간은 {MIN_DRILL_MINUTES}분 이상이어야 해요.")
    if len({it.drill_id for it in items}) != len(items):
        errors.append("같은 드릴이 두 번 들어 있어요.")
    return list(dict.fromkeys(errors))
