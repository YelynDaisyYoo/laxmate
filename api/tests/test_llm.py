"""LLM layer tests with no network: prompt building, answer validation, retry and fallback
(ported from v1 tests/llm.test.ts, plus retry tests for call_json)."""

import json
import re

import pytest

from app.engine.compose import compose_session
from app.llm.client import call_json
from app.llm.prompts import build_feedback_prompt, build_plan_prompt
from app.llm.validate import (
    LogSummary,
    PlanCheckContext,
    ValidationFailed,
    build_rule_feedback,
    extract_json,
    validate_feedback,
    validate_llm_plan,
)
from tests.fixtures import seed_drills, skill_names, team_conditions

composed = compose_session(seed_drills, team_conditions, 5)
prompt = build_plan_prompt(
    conditions=team_conditions,
    drills=seed_drills,
    pools=composed.pools,
    budgets=composed.budgets,
    draft=composed.items,
)
id_to_code = {i: code for code, i in prompt.code_to_id.items()}
ctx = PlanCheckContext(prompt.code_to_id, composed.pools, composed.budgets)


def good_response() -> dict:
    phases: dict[str, list] = {}
    for it in composed.items:
        phases.setdefault(it.phase, []).append(
            {
                "drill": id_to_code[it.drill_id],
                "minutes": it.minutes,
                "coaching_point": "시선을 앞에 두기",
            }
        )
    return {"phases": phases}


def summary(**over) -> LogSummary:
    base = dict(
        completion_rate=0.8,
        rpe=6,
        confidence=3,
        focus=4,
        tension=2,
        has_reflection=True,
        completed_skills=["패스·캐치"],
        skipped_skills=["슈팅"],
    )
    return LogSummary(**{**base, **over})


# ── Prompts ──────────────────────────────────────────────


def test_prompt_exposes_codes_not_drill_ids():
    assert "d1:" in prompt.user
    for d in seed_drills:
        assert f"{d.id}:" not in prompt.user


def test_feedback_prompt_has_no_identity_fields():
    p = build_feedback_prompt(
        current=summary(),
        recent=[],
        reflection="오늘 왼손 패스가 잘 안 됐다",
        target_skill="패스·캐치",
        skill_names=skill_names,
        want_mental=True,
    )
    assert not re.search("이름|이메일|팀명", p.user)
    assert '"mental"' in p.user


# ── Plan validation ──────────────────────────────────────


def test_json_is_extracted_from_prose_and_code_fences():
    text = "여기 있어요\n```json\n" + json.dumps(good_response(), ensure_ascii=False) + "\n```"
    assert validate_llm_plan(extract_json(text), ctx)


def test_good_answer_is_used_with_coaching_points():
    items = validate_llm_plan(good_response(), ctx)
    assert len(items) == len(composed.items)
    assert items[0].coaching_point == "시선을 앞에 두기"


def test_unknown_drill_is_rejected():
    r = good_response()
    r["phases"]["main"][0]["drill"] = "d999"
    with pytest.raises(ValidationFailed):
        validate_llm_plan(r, ctx)


def test_drill_from_another_phase_is_rejected():
    r = good_response()
    r["phases"]["main"][0]["drill"] = r["phases"]["warmup"][0]["drill"]
    with pytest.raises(ValidationFailed):
        validate_llm_plan(r, ctx)


def test_duplicates_and_short_drills_are_rejected():
    dup = good_response()
    dup["phases"]["main"].append(dict(dup["phases"]["main"][0]))
    with pytest.raises(ValidationFailed):
        validate_llm_plan(dup, ctx)
    short = good_response()
    short["phases"]["cooldown"][0]["minutes"] = 1
    with pytest.raises(ValidationFailed):
        validate_llm_plan(short, ctx)


def test_phase_total_is_corrected_on_last_drill():
    r = good_response()
    r["phases"]["main"][-1]["minutes"] += 3
    items = validate_llm_plan(r, ctx)
    assert sum(i.minutes for i in items if i.phase == "main") == composed.budgets["main"]


# ── Feedback validation ──────────────────────────────────

GOOD_FEEDBACK = {
    "technical": {
        "strengths": ["왼손 패스 정확도가 좋아졌어요"],
        "improvements": ["슈팅 드릴을 끝까지 소화하지 못했어요"],
        "next_skill": "슈팅",
        "next_suggestion": "다음 훈련 메인에 스팟 슈팅을 넣어 보세요",
    },
    "mental": {"encouragement": "꾸준히 기록하는 습관이 멋져요", "routines": ["시작 전 호흡 5회"]},
}


def test_good_feedback_passes():
    fb = validate_feedback(GOOD_FEEDBACK, skill_names=skill_names, want_mental=True)
    assert fb.technical.next_skill == "슈팅"


def test_unknown_next_skill_becomes_none():
    raw = {**GOOD_FEEDBACK, "technical": {**GOOD_FEEDBACK["technical"], "next_skill": "페이스오프"}}
    assert (
        validate_feedback(raw, skill_names=skill_names, want_mental=True).technical.next_skill
        is None
    )


def test_medical_wording_is_rejected():
    bad = {
        **GOOD_FEEDBACK,
        "mental": {
            **GOOD_FEEDBACK["mental"],
            "encouragement": "불안장애일 수 있으니 상담을 받아 보세요",
        },
    }
    with pytest.raises(ValidationFailed):
        validate_feedback(bad, skill_names=skill_names, want_mental=True)


def test_mental_feedback_skipped_when_not_wanted():
    fb = validate_feedback(
        {"technical": GOOD_FEEDBACK["technical"]}, skill_names=skill_names, want_mental=False
    )
    assert fb.mental is None


def test_rule_feedback_fallback():
    fb = build_rule_feedback(summary(rpe=9, tension=5), [summary(rpe=5), summary(rpe=6)])
    assert fb.technical.strengths and fb.technical.improvements
    assert fb.technical.next_skill == "슈팅"
    assert fb.mental and any("호흡" in r for r in fb.mental.routines)
    no_psych = build_rule_feedback(
        summary(confidence=None, focus=None, tension=None, has_reflection=False), []
    )
    assert no_psych.mental is None


# ── Retry and fallback ───────────────────────────────────


def validate(raw):
    return validate_llm_plan(raw, ctx)


def test_no_api_key_means_rule_only():
    assert call_json(None, prompt, validate) is None


def test_bad_answer_then_good_answer_uses_second():
    answers = iter(["not json", json.dumps(good_response())])
    calls = []

    def caller(p):
        calls.append(p)
        return next(answers)

    assert call_json(caller, prompt, validate) is not None
    assert len(calls) == 2


def test_two_failures_return_none():
    def caller(p):
        raise TimeoutError("slow")

    assert call_json(caller, prompt, validate) is None
