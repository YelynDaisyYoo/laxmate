"""Validation of LLM answers and the rule-based fallback feedback (ported from v1 validate.ts).

An LLM answer is used only if it parses as JSON, matches the schema and passes the
engine rules again. Anything else is rejected and the rule-based result stands.
"""

import json
import re
from dataclasses import dataclass, field
from typing import Any

from app.engine.rules import MIN_DRILL_MINUTES
from app.engine.types import Phase, PhaseBudgets, PlanItem, active_phases


class ValidationFailed(Exception):
    pass


def extract_json(text: str) -> Any:
    """First JSON object in the text; tolerates code fences and surrounding prose."""
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValidationFailed("JSON 객체를 찾지 못함")
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise ValidationFailed(f"JSON 파싱 실패: {exc.msg}") from exc


def _clean_text(v: Any, max_len: int) -> str | None:
    if not isinstance(v, str) or not v.strip():
        return None
    return re.sub(r"\s+", " ", v.strip())[:max_len]


def _as_int(v: Any) -> int | None:
    """Number(v) + Number.isInteger in JS: accepts 5, 5.0 and "5"; rejects booleans."""
    if isinstance(v, bool):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return int(f) if f.is_integer() else None


# ── Session plan ─────────────────────────────────────────


@dataclass
class PlanCheckContext:
    code_to_id: dict[str, str]  # short code sent to the LLM (d1, d2, ...) -> drill id
    pools: dict[Phase, list[str]]  # allowed drill ids per phase (passed the rule filter)
    budgets: PhaseBudgets


def validate_llm_plan(raw: Any, ctx: PlanCheckContext) -> list[PlanItem]:
    """Rejects unknown drills, drills from another phase, duplicates and drills under
    2 minutes. A phase total that is slightly off is corrected on its last drill."""
    if not isinstance(raw, dict) or not isinstance(raw.get("phases"), dict):
        raise ValidationFailed("phases 객체가 없음")
    phases = raw["phases"]
    used: set[str] = set()
    items: list[PlanItem] = []

    for phase in active_phases(ctx.budgets):
        entries = phases.get(phase)
        if not isinstance(entries, list) or not entries:
            raise ValidationFailed(f"{phase} 구간이 비어 있음")
        allowed = set(ctx.pools[phase])
        phase_items: list[PlanItem] = []
        for entry in entries:
            if not isinstance(entry, dict):
                raise ValidationFailed("항목 형식 오류")
            code = entry.get("drill").strip() if isinstance(entry.get("drill"), str) else ""
            drill_id = ctx.code_to_id.get(code)
            if drill_id is None:
                raise ValidationFailed(f"DB에 없는 드릴: {code}")
            if drill_id not in allowed:
                raise ValidationFailed(f"{phase} 구간에 허용되지 않은 드릴: {code}")
            if drill_id in used:
                raise ValidationFailed(f"중복 드릴: {code}")
            minutes = _as_int(entry.get("minutes"))
            if minutes is None or minutes < MIN_DRILL_MINUTES:
                raise ValidationFailed(f"시간 오류: {code}")
            used.add(drill_id)
            phase_items.append(
                PlanItem(
                    drill_id=drill_id,
                    phase=phase,
                    minutes=minutes,
                    coaching_point=_clean_text(entry.get("coaching_point"), 120),
                )
            )
        diff = ctx.budgets[phase] - sum(it.minutes for it in phase_items)
        if diff:
            last = phase_items[-1]
            if last.minutes + diff < MIN_DRILL_MINUTES:
                raise ValidationFailed(f"{phase} 시간 합계를 맞출 수 없음")
            last.minutes += diff
        items.extend(phase_items)
    return items


# ── Feedback ─────────────────────────────────────────────


@dataclass
class TechnicalFeedback:
    strengths: list[str]
    improvements: list[str]
    next_skill: str | None
    next_suggestion: str


@dataclass
class MentalFeedback:
    encouragement: str
    routines: list[str]


@dataclass
class Feedback:
    technical: TechnicalFeedback
    mental: MentalFeedback | None


# No diagnostic or medical wording in feedback.
BANNED = [
    "진단",
    "우울증",
    "불안장애",
    "공황",
    "정신과",
    "약물",
    "처방",
    "치료가 필요",
    "상담을 받",
]


def _text_list(v: Any, max_items: int, max_len: int) -> list[str]:
    if not isinstance(v, list):
        return []
    cleaned = [_clean_text(x, max_len) for x in v]
    return [x for x in cleaned if x][:max_items]


def validate_feedback(raw: Any, *, skill_names: list[str], want_mental: bool) -> Feedback:
    if not isinstance(raw, dict) or not isinstance(raw.get("technical"), dict):
        raise ValidationFailed("technical 객체가 없음")
    t = raw["technical"]
    strengths = _text_list(t.get("strengths"), 3, 140)
    improvements = _text_list(t.get("improvements"), 3, 140)
    next_suggestion = _clean_text(t.get("next_suggestion"), 160)
    if not strengths or not improvements or not next_suggestion:
        raise ValidationFailed("기술 피드백 필수 항목 누락")
    # The next-session suggestion must be a known skill tag; anything else is dropped.
    raw_skill = t.get("next_skill")
    next_skill = (
        raw_skill.strip()
        if isinstance(raw_skill, str) and raw_skill.strip() in skill_names
        else None
    )

    mental: MentalFeedback | None = None
    if want_mental:
        m = raw.get("mental")
        if not isinstance(m, dict):
            raise ValidationFailed("mental 객체가 없음")
        encouragement = _clean_text(m.get("encouragement"), 200)
        routines = _text_list(m.get("routines"), 3, 120)
        if not encouragement or not routines:
            raise ValidationFailed("멘탈 피드백 필수 항목 누락")
        mental = MentalFeedback(encouragement=encouragement, routines=routines)

    all_text = " ".join(
        [*strengths, *improvements, next_suggestion]
        + ([mental.encouragement, *mental.routines] if mental else [])
    )
    hit = next((w for w in BANNED if w in all_text), None)
    if hit:
        raise ValidationFailed(f"금지 표현 포함: {hit}")

    return Feedback(
        technical=TechnicalFeedback(strengths, improvements, next_skill, next_suggestion),
        mental=mental,
    )


# ── Rule-based feedback when the LLM fails ───────────────


@dataclass
class LogSummary:
    completion_rate: float  # 0..1
    rpe: int | None = None
    confidence: int | None = None
    focus: int | None = None
    tension: int | None = None
    has_reflection: bool = False
    completed_skills: list[str] = field(default_factory=list)
    skipped_skills: list[str] = field(default_factory=list)


def build_rule_feedback(current: LogSummary, recent: list[LogSummary]) -> Feedback:
    strengths: list[str] = []
    improvements: list[str] = []

    if current.completion_rate >= 0.9:
        strengths.append("계획한 드릴을 거의 모두 끝까지 소화함")
    elif current.completion_rate >= 0.6:
        strengths.append("계획한 드릴의 절반 이상을 완료함")
    else:
        improvements.append(
            "완료하지 못한 드릴이 많음. 다음에는 총 시간을 줄이거나 드릴 수를 줄여 보기"
        )

    if current.rpe is not None:
        if current.rpe >= 9:
            improvements.append(
                f"체감 강도 {current.rpe}로 매우 높음. "
                "다음 훈련은 강도를 한 단계 낮춰 회복 시간 확보"
            )
        elif current.rpe <= 3:
            improvements.append(
                f"체감 강도 {current.rpe}로 낮은 편. 경쟁형 드릴이나 시간을 늘려 자극을 높여 보기"
            )
        else:
            strengths.append(f"체감 강도 {current.rpe}로 적절한 부하를 유지함")

    prev = [r for r in recent if r.rpe is not None]
    if len(prev) >= 2 and current.rpe is not None:
        avg = sum(r.rpe or 0 for r in prev) / len(prev)
        if current.rpe - avg >= 2:
            improvements.append("최근 평균보다 강도가 크게 올라감. 다음 훈련 전 컨디션을 확인하기")

    if not strengths:
        strengths.append("훈련을 시작하고 기록까지 남긴 것 자체가 좋은 습관임")
    if not improvements:
        improvements.append("지금 흐름을 유지하면서 약한 손 패스 비중을 조금 늘려 보기")

    next_skill = current.skipped_skills[0] if current.skipped_skills else None
    next_suggestion = (
        f"이번에 건너뛴 {next_skill} 드릴을 다음 훈련 메인에 넣어 보기"
        if next_skill
        else "이번 훈련 목표를 유지하고 난이도를 한 단계 올린 드릴을 하나 추가해 보기"
    )

    mental: MentalFeedback | None = None
    has_psych = any(v is not None for v in (current.confidence, current.focus, current.tension))
    if has_psych or current.has_reflection:
        routines: list[str] = []
        if (current.tension if current.tension is not None else 0) >= 4:
            routines.append("훈련 시작 전 4초 들이쉬고 6초 내쉬는 호흡을 5회 반복")
        if (current.focus if current.focus is not None else 5) <= 2:
            routines.append('드릴마다 "오늘의 한 가지" 체크 포인트를 정하고 그것만 의식하기')
        if (current.confidence if current.confidence is not None else 5) <= 2:
            routines.append("잘 되는 드릴로 시작해 성공 경험을 먼저 쌓고 어려운 드릴로 넘어가기")
        if not routines:
            routines.append("훈련 후 잘된 점 한 가지를 짧게 적어 두기")
        mental = MentalFeedback(
            encouragement="오늘도 훈련을 마치고 스스로를 돌아본 점이 가장 큰 성장 포인트예요.",
            routines=routines,
        )
    return Feedback(
        technical=TechnicalFeedback(strengths, improvements, next_skill, next_suggestion),
        mental=mental,
    )
