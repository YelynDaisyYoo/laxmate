"""POST /sessions/generate with the database and the LLM replaced by fakes."""

import json

import pytest

from app.drills import get_drill_loader
from app.routers.sessions import get_llm_caller
from tests.conftest import make_token
from tests.fixtures import seed_drills

AUTH = {"Authorization": f"Bearer {make_token()}"}
BODY = {
    "conditions": {
        "gender_mode": "women",
        "session_type": "team",
        "player_count": 12,
        "total_minutes": 90,
        "goals_available": 2,
        "balls_available": 20,
        "space": "full",
        "has_goalie": True,
        "experience": "advanced",
        "target_skills": ["슈팅"],
    },
    "seed": 5,
}


@pytest.fixture
def api(client):
    app = client.app
    app.dependency_overrides[get_drill_loader] = lambda: lambda claims: seed_drills
    app.dependency_overrides[get_llm_caller] = lambda: None
    yield client
    app.dependency_overrides.clear()


def test_requires_login(api):
    assert api.post("/sessions/generate", json=BODY).status_code == 401


def test_rule_only_session(api):
    res = api.post("/sessions/generate", json=BODY, headers=AUTH)
    assert res.status_code == 200
    data = res.json()
    assert data["generated_by"] == "rule"
    assert sum(i["minutes"] for i in data["items"]) == 90
    assert all(i["drill_name"] for i in data["items"])


def test_invalid_conditions_return_messages(api):
    bad = {**BODY, "conditions": {**BODY["conditions"], "total_minutes": 500}}
    res = api.post("/sessions/generate", json=bad, headers=AUTH)
    assert res.status_code == 422
    assert "총 시간은 15~180분 사이로 입력해 주세요." in res.json()["detail"]


def test_no_candidates_returns_message(api):
    field = {**BODY, "conditions": {**BODY["conditions"], "format": "field"}}
    res = api.post("/sessions/generate", json=field, headers=AUTH)
    assert res.status_code == 422


def test_llm_answer_is_used_when_valid(api):
    """The fake LLM echoes the rule draft back with coaching points."""
    draft = api.post("/sessions/generate", json={**BODY, "use_llm": False}, headers=AUTH).json()

    def fake_llm(prompt):
        name_to_code = {}
        for line in prompt.user.splitlines():
            if line.startswith("- d") and ":" in line:
                code, rest = line[2:].split(":", 1)
                name_to_code[rest.split("|")[0].strip()] = code.strip()
        phases = {}
        for it in draft["items"]:
            phases.setdefault(it["phase"], []).append(
                {
                    "drill": name_to_code[it["drill_name"]],
                    "minutes": it["minutes"],
                    "coaching_point": "스텝 먼저",
                }
            )
        return json.dumps({"phases": phases})

    api.app.dependency_overrides[get_llm_caller] = lambda: fake_llm
    data = api.post("/sessions/generate", json=BODY, headers=AUTH).json()
    assert data["generated_by"] == "rule_llm"
    assert all(i["coaching_point"] == "스텝 먼저" for i in data["items"])


def test_bad_llm_answer_falls_back_to_rules(api):
    api.app.dependency_overrides[get_llm_caller] = lambda: lambda prompt: '{"phases": {}}'
    data = api.post("/sessions/generate", json=BODY, headers=AUTH).json()
    assert data["generated_by"] == "rule"
