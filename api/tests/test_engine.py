"""Engine tests ported one-to-one from v1 tests/engine.test.ts."""

from dataclasses import replace

import pytest

from app.engine.compose import (
    compose_session,
    find_alternatives,
    phase_budgets,
    regenerate_phase,
    seeded_random,
    summarize,
    validate_edit,
)
from app.engine.rules import MAX_CONTACT, check_drill, filter_drills, validate_conditions
from app.engine.types import PHASES, NoCandidatesError, PlanItem
from tests.fixtures import by_id, seed_drills, solo_conditions, team_conditions


def drill(i: str):
    return by_id[i]


# ── Rule filter ──────────────────────────────────────────


def test_unreviewed_drills_are_excluded():
    assert (
        check_drill(replace(drill("wall-ball"), is_reviewed=False), solo_conditions)
        == "not_reviewed"
    )


def test_goalie_drills_need_a_goalie():
    four = replace(team_conditions, player_count=4)
    assert check_drill(drill("goalie-warmup"), replace(four, has_goalie=False)) == "goalie"
    assert check_drill(drill("goalie-warmup"), four) is None


def test_full_contact_allowed_for_men_not_women():
    assert check_drill(drill("sixes-scrimmage"), team_conditions) == "contact"
    assert (
        check_drill(drill("sixes-scrimmage"), replace(team_conditions, gender_mode="men")) is None
    )


def test_mixed_sessions_use_no_contact_drills_only():
    mixed = replace(team_conditions, gender_mode="mixed")
    assert MAX_CONTACT["mixed"] == "none"
    assert all(d.contact_level == "none" for d in filter_drills(seed_drills, mixed))


def test_players_goals_balls_space_difficulty():
    assert check_drill(drill("star-drill"), solo_conditions) == "players"
    assert check_drill(drill("spot-shooting"), solo_conditions) == "goals"
    one_goal = replace(solo_conditions, goals_available=1, balls_available=3)
    assert check_drill(drill("spot-shooting"), one_goal) == "balls"
    assert check_drill(drill("spot-shooting"), replace(one_goal, balls_available=10)) == "space"
    six_mid = replace(team_conditions, player_count=6, experience="intermediate")
    assert check_drill(drill("fake-shoot"), six_mid) == "difficulty"


def test_men_only_drills_excluded_for_women_and_mixed():
    men_only = replace(drill("wall-ball"), gender_scope="men")
    assert check_drill(men_only, replace(solo_conditions, gender_mode="women")) == "gender"
    assert check_drill(men_only, solo_conditions) is None


# ── Condition validation ─────────────────────────────────


def test_valid_conditions_have_no_errors():
    assert validate_conditions(team_conditions) == []


def test_out_of_range_values_and_solo_player_count():
    errors = validate_conditions(replace(solo_conditions, player_count=3, total_minutes=200))
    assert len(errors) == 2


def test_target_skills_max_three_and_unique():
    ok = replace(team_conditions, target_skills=("슈팅", "패스·캐치", "그라운드볼"))
    assert validate_conditions(ok) == []
    assert validate_conditions(replace(team_conditions, target_skills=())) == []
    four = replace(team_conditions, target_skills=("슈팅", "패스·캐치", "그라운드볼", "트랜지션"))
    assert len(validate_conditions(four)) == 1
    assert len(validate_conditions(replace(team_conditions, target_skills=("슈팅", "슈팅")))) == 1


# ── Composition and time allocation ──────────────────────


@pytest.mark.parametrize("total", [15, 30, 45, 60, 90, 120, 180])
def test_phase_totals_add_up_exactly(total):
    res = compose_session(seed_drills, replace(team_conditions, total_minutes=total), 42)
    s = summarize(res.items)
    assert s["total"] == total
    for p in PHASES:
        assert s[p] == res.budgets.get(p, 0), p
    assert validate_edit(res.items) == []


def test_phase_budgets():
    assert phase_budgets(15) == {"warmup": 3, "main": 10, "cooldown": 2}
    assert phase_budgets(90) == {"warmup": 14, "main": 67, "cooldown": 9}


@pytest.mark.parametrize("seed", [7, 8, 9])
def test_target_skill_drills_fill_at_least_half_of_main(seed):
    main = [
        i for i in compose_session(seed_drills, team_conditions, seed).items if i.phase == "main"
    ]
    targeted = [i for i in main if "슈팅" in drill(i.drill_id).skills]
    assert len(targeted) * 2 >= len(main)


@pytest.mark.parametrize("seed", [7, 8, 9])
def test_multiple_targets_are_covered(seed):
    targets = ("슈팅", "그라운드볼")
    c = replace(team_conditions, target_skills=targets)
    main = [i for i in compose_session(seed_drills, c, seed).items if i.phase == "main"]
    targeted = [i for i in main if any(t in drill(i.drill_id).skills for t in targets)]
    assert len(targeted) * 2 >= len(main)


def test_main_goes_from_easy_to_hard():
    rank = {"beginner": 0, "intermediate": 1, "advanced": 2}
    main = [i for i in compose_session(seed_drills, team_conditions, 3).items if i.phase == "main"]
    levels = [rank[drill(i.drill_id).difficulty] for i in main]
    assert levels == sorted(levels)


@pytest.mark.parametrize("seed", [1, 2, 3, 4, 5])
def test_every_generated_drill_passes_the_rules(seed):
    for it in compose_session(seed_drills, solo_conditions, seed).items:
        assert check_drill(drill(it.drill_id), solo_conditions) is None


def test_same_seed_same_session():
    a = compose_session(seed_drills, team_conditions, 100)
    b = compose_session(seed_drills, team_conditions, 100)
    assert a.items == b.items


def test_seeded_random_matches_v1_mulberry32():
    # First outputs of mulberry32(42) as produced by the v1 TypeScript implementation.
    r = seeded_random(42)
    assert [round(r(), 10) for _ in range(3)] == [0.6011037519, 0.4482905590, 0.8524657935]


def test_warmup_and_cooldown_drills_never_in_main():
    for it in compose_session(seed_drills, team_conditions, 9).items:
        if it.phase == "main":
            assert "워밍업" not in drill(it.drill_id).skills
            assert "쿨다운" not in drill(it.drill_id).skills


def test_shortage_is_flagged_for_the_llm():
    res = compose_session(seed_drills, replace(solo_conditions, total_minutes=180), 1)
    assert "main" in res.shortage
    assert summarize(res.items)["total"] == 180


def test_no_matching_drills_raises():
    with pytest.raises(NoCandidatesError):
        compose_session(seed_drills, replace(team_conditions, format="field"), 1)


# ── Editing ──────────────────────────────────────────────

base = compose_session(seed_drills, team_conditions, 11)


def test_partial_regeneration_keeps_other_phases():
    nxt = regenerate_phase(base.items, "main", seed_drills, team_conditions, 12)
    for p in ("warmup", "cooldown"):
        assert [i for i in nxt if i.phase == p] == [i for i in base.items if i.phase == p]
    assert summarize(nxt)["main"] == summarize(base.items)["main"]
    assert validate_edit(nxt) == []


def test_alternatives_are_new_same_phase_and_at_most_three():
    target = next(i for i in base.items if i.phase == "main")
    alts = find_alternatives(base.items, target, seed_drills, team_conditions)
    assert 0 < len(alts) <= 3
    in_plan = {i.drill_id for i in base.items}
    for a in alts:
        assert a.id not in in_plan
        assert "워밍업" not in a.skills and "쿨다운" not in a.skills


def test_invalid_edits_are_rejected():
    assert validate_edit([i for i in base.items if i.phase != "cooldown"])
    too_short = [replace(i, minutes=1) if n == 0 else i for n, i in enumerate(base.items)]
    assert validate_edit(too_short)
    dup = [*base.items, PlanItem(**vars(base.items[1]))]
    assert validate_edit(dup)
