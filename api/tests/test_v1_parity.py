"""The Python engine must produce exactly what the v1 TypeScript engine produced.

tests/data/v1-parity.json was recorded by running the v1 engine (Node) on the same
seed drills: 3 condition sets x 6 seeds, covering compose, partial regeneration
and alternatives.
"""

import json
from dataclasses import replace
from pathlib import Path

import pytest

from app.engine.compose import compose_session, find_alternatives, regenerate_phase
from tests.fixtures import seed_drills, solo_conditions, team_conditions

CASES = json.loads((Path(__file__).parent / "data" / "v1-parity.json").read_text("utf-8"))
CONDITIONS = {
    "team": team_conditions,
    "solo": solo_conditions,
    "mixed8": replace(
        team_conditions,
        gender_mode="mixed",
        player_count=8,
        total_minutes=60,
        target_skills=("패스·캐치", "그라운드볼"),
        experience="intermediate",
    ),
}


def triples(items):
    return [[i.drill_id, i.phase, i.minutes] for i in items]


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['name']}-seed{c['seed']}")
def test_matches_v1(case):
    c = CONDITIONS[case["name"]]
    res = compose_session(seed_drills, c, case["seed"])
    assert triples(res.items) == case["items"]
    assert res.shortage == case["shortage"]
    assert res.pools == case["pools"]

    regen = regenerate_phase(res.items, "main", seed_drills, c, case["seed"] + 1)
    assert triples(regen) == case["regen"]

    first_main = next(i for i in res.items if i.phase == "main")
    alts = find_alternatives(res.items, first_main, seed_drills, c)
    assert [a.id for a in alts] == case["alts"]
