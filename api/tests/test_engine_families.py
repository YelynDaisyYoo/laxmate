"""A drill and its own variants (easy / hard / left hand) never share one session."""

from dataclasses import replace

from app.engine.compose import compose_session, find_alternatives, regenerate_phase
from tests.fixtures import seed_drills, solo_conditions, team_conditions


def with_variants():
    """Every seed drill gets two copies that belong to its family, like 0006's variants."""
    base = list(seed_drills)
    out = list(base)
    for d in base:
        for tag in ("hard", "left"):
            out.append(replace(d, id=f"{d.id}-{tag}", name=f"{d.name} ({tag})", family=d.id))
    return out


def families(items, drills):
    fam = {d.id: d.family_key for d in drills}
    return [fam[it.drill_id] for it in items]


def test_family_key_defaults_to_own_id():
    d = list(seed_drills)[0]
    assert d.family_key == d.id
    assert replace(d, family="base-1").family_key == "base-1"


def test_compose_never_repeats_a_family():
    drills = with_variants()
    for seed in range(40):
        for c in (team_conditions, solo_conditions):
            r = compose_session(drills, c, seed=seed)
            fams = families(r.items, drills)
            assert len(fams) == len(set(fams)), (seed, c)


def test_regenerate_keeps_families_apart():
    drills = with_variants()
    c = team_conditions
    r = compose_session(drills, c, seed=3)
    for seed in range(20):
        items = regenerate_phase(r.items, "main", drills, c, seed=seed)
        fams = families(items, drills)
        assert len(fams) == len(set(fams))


def test_alternatives_allow_own_variants_but_not_other_families():
    drills = with_variants()
    c = team_conditions
    r = compose_session(drills, c, seed=5)
    target = next(it for it in r.items if it.phase == "main")
    fam = {d.id: d.family_key for d in drills}
    others = {fam[it.drill_id] for it in r.items if it.drill_id != target.drill_id}
    for d in find_alternatives(r.items, target, drills, c, count=10):
        assert d.family_key not in others
