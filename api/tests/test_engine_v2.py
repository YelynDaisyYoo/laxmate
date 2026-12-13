"""v2 form conditions: focus areas, contact choice, dominant and weak hand."""

from dataclasses import replace

from app.engine.compose import compose_session
from app.engine.rules import allowed_contact, check_drill, validate_conditions
from tests.fixtures import seed_drills, team_conditions


def with_areas_and_hands():
    """Seed drills get areas; every main drill gets right/left copies in its family."""
    areas = ("offense", "defense", "fundamentals", "clear")
    out = []
    for n, d in enumerate(seed_drills):
        base = replace(d, area=areas[n % len(areas)])
        out.append(base)
        if "워밍업" in d.skills or "쿨다운" in d.skills:
            continue
        for hand in ("right", "left"):
            out.append(
                replace(
                    base, id=f"{d.id}-{hand}", name=f"{d.name} ({hand})", family=d.id, hand=hand
                )
            )
    return out


def by_id(drills):
    return {d.id: d for d in drills}


def test_contact_never_goes_above_the_league_rule():
    women = replace(team_conditions, gender_mode="women")
    assert allowed_contact(replace(women, max_contact="full")) == "limited"
    assert allowed_contact(replace(women, max_contact="none")) == "none"
    assert allowed_contact(replace(women, max_contact=None)) == "limited"
    assert (
        allowed_contact(replace(team_conditions, gender_mode="men", max_contact="limited"))
        == "limited"
    )


def test_low_contact_choice_filters_drills():
    drills = with_areas_and_hands()
    c = replace(team_conditions, gender_mode="men", max_contact="none")
    r = compose_session(drills, c, seed=1)
    d = by_id(drills)
    assert all(d[it.drill_id].contact_level == "none" for it in r.items)


def test_other_hand_only_when_asked():
    drills = with_areas_and_hands()
    left = next(d for d in drills if d.hand == "left")
    c = replace(team_conditions, dominant_hand="right")
    if check_drill(replace(left, hand=None), c) is None:  # the drill fits otherwise
        assert check_drill(left, c) == "hand"
        assert check_drill(left, replace(c, include_weak_hand=True)) is None
        assert check_drill(left, replace(c, dominant_hand="left")) is None


def test_weak_hand_drill_is_included_when_asked():
    drills = with_areas_and_hands()
    d = by_id(drills)
    for seed in range(30):
        c = replace(team_conditions, dominant_hand="right", include_weak_hand=True)
        r = compose_session(drills, c, seed=seed)
        main = [it for it in r.items if it.phase == "main"]
        assert any(d[it.drill_id].hand == "left" for it in main), seed
        fams = [d[it.drill_id].family_key for it in r.items]
        assert len(fams) == len(set(fams)), seed
        assert sum(it.minutes for it in r.items) == c.total_minutes


def test_no_weak_hand_drills_by_default():
    drills = with_areas_and_hands()
    d = by_id(drills)
    for seed in range(20):
        r = compose_session(drills, replace(team_conditions, dominant_hand="right"), seed=seed)
        assert not any(d[it.drill_id].hand == "left" for it in r.items), seed


def test_focus_area_drills_lead_the_main_phase():
    drills = with_areas_and_hands()
    d = by_id(drills)
    c = replace(team_conditions, focus_areas=("defense",))
    hits = 0
    for seed in range(20):
        r = compose_session(drills, c, seed=seed)
        main = [it for it in r.items if it.phase == "main"]
        hits += sum(1 for it in main if d[it.drill_id].area == "defense")
        assert main
    # defense is one area in four; with focus it should clearly dominate
    total = sum(
        len([it for it in compose_session(drills, c, seed=s).items if it.phase == "main"])
        for s in range(20)
    )
    assert hits / total > 0.5


def test_focus_area_limits():
    assert validate_conditions(replace(team_conditions, focus_areas=("offense", "defense"))) == []
    assert validate_conditions(
        replace(team_conditions, focus_areas=("offense", "defense", "clear"))
    )
    assert validate_conditions(replace(team_conditions, focus_areas=("offense", "offense")))
    assert validate_conditions(replace(team_conditions, focus_areas=("swimming",)))  # type: ignore[arg-type]
