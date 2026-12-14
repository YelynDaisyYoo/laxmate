"""Prompt building (ported from v1 prompts.ts). No names, emails or team names go into prompts."""

import math
from dataclasses import dataclass

from app.engine.types import Conditions, EngineDrill, Phase, PhaseBudgets, PlanItem, active_phases
from app.llm.validate import LogSummary

PHASE_KO = {"warmup": "워밍업", "main": "메인", "game": "게임", "cooldown": "쿨다운"}
LEVEL_KO = {"novice": "입문", "beginner": "초급", "intermediate": "중급", "advanced": "고급"}
GENDER_KO = {"men": "남자", "women": "여자", "mixed": "혼성"}
SPACE_KO = {"small": "사이드(벽 사용 가능한 좁은 곳)", "half": "하프 코트", "full": "풀 코트"}
AREA_KO = {
    "fundamentals": "기본기",
    "offense": "공격",
    "defense": "수비",
    "agility": "어질리티",
    "clear": "클리어",
    "ride": "라이드",
    "goalie": "골리",
    "game": "게임형",
    "warmup_recovery": "워밍업·회복",
    "draw_faceoff": "드로우",
}


@dataclass
class Prompt:
    system: str
    user: str


@dataclass
class PlanPrompt(Prompt):
    code_to_id: dict[str, str]


def build_plan_prompt(
    *,
    conditions: Conditions,
    drills: list[EngineDrill],
    pools: dict[Phase, list[str]],
    budgets: PhaseBudgets,
    draft: list[PlanItem],
) -> PlanPrompt:
    c = conditions
    phases = active_phases(budgets)
    by_id = {d.id: d for d in drills}
    all_ids = list(dict.fromkeys(i for p in phases for i in pools[p]))
    code_to_id = {f"d{n}": i for n, i in enumerate(all_ids, start=1)}
    id_to_code = {i: code for code, i in code_to_id.items()}

    def describe(drill_id: str) -> str:
        d = by_id[drill_id]
        return (
            f"- {id_to_code[drill_id]}: {d.name} | 기술: {', '.join(d.skills)} | "
            f"기본 {d.default_minutes}분 | {LEVEL_KO[d.difficulty]}"
        )

    candidates = "\n\n".join(
        f"[{PHASE_KO[p]} 후보 · 목표 {budgets[p]}분]\n" + "\n".join(describe(i) for i in pools[p])
        for p in phases
    )
    draft_text = "\n".join(
        f"{PHASE_KO[p]}: "
        + ", ".join(f"{id_to_code[it.drill_id]}({it.minutes}분)" for it in draft if it.phase == p)
        for p in phases
    )

    system = "\n".join(
        [
            "너는 라크로스 식시즈(Sixes) 훈련을 설계하는 코치 보조야.",
            "반드시 주어진 후보 드릴 코드만 사용하고, 각 구간에는 그 구간의 후보만 넣어.",
            "같은 드릴을 두 번 쓰지 말고, 드릴 시간은 2분 이상 정수로, "
            "구간별 시간 합계를 목표와 정확히 맞춰.",
            "코칭 포인트는 선수가 현장에서 바로 이해할 수 있는 한국어 한 문장(40자 이내)으로 써.",
            "설명 없이 JSON 하나만 출력해.",
        ]
    )
    who = f"팀 훈련 {c.player_count}명" if c.session_type == "team" else "개인 훈련"
    targets = ", ".join(c.target_skills) if c.target_skills else "지정 없음"
    focus = ", ".join(AREA_KO[a] for a in c.focus_areas) if c.focus_areas else "지정 없음"
    hand = "오른손" if c.dominant_hand == "right" else "왼손"
    weak = (
        f", 약한 손({'왼손' if c.dominant_hand == 'right' else '오른손'}) 드릴 포함"
        if c.include_weak_hand
        else ""
    )
    user = f"""훈련 조건
- 성별: {GENDER_KO[c.gender_mode]} / {who}
- 총 {c.total_minutes}분 / 골대 {c.goals_available}개, 공 {c.balls_available}개 / 공간: {SPACE_KO[c.space]} / 골리 {"있음" if c.has_goalie else "없음"}
- 경력: {LEVEL_KO[c.experience]} / 훈련 목표: {targets}
- 집중 영역: {focus} / 주 사용 손: {hand}{weak}

{candidates}

규칙 기반 초안 (참고용, 개선 가능)
{draft_text}

요청: 훈련 목표에 맞게 메인 드릴의 조합과 순서를 다듬고(쉬운 것→경쟁·게임형), 드릴마다 코칭 포인트를 붙여 줘.

출력 형식 (구간: {", ".join(phases)}):
{{"phases":{{"warmup":[{{"drill":"d1","minutes":5,"coaching_point":"..."}}],"main":[...]{', "game":[...]' if "game" in phases else ""},"cooldown":[...]}}}}"""  # noqa: E501
    return PlanPrompt(system=system, user=user, code_to_id=code_to_id)


def _fmt(s: LogSummary) -> str:
    def v(x: int | None) -> str:
        return "-" if x is None else str(x)

    pct = math.floor(s.completion_rate * 100 + 0.5)
    return (
        f"완료율 {pct}%, RPE {v(s.rpe)}, 자신감 {v(s.confidence)}, "
        f"집중도 {v(s.focus)}, 긴장도 {v(s.tension)}"
    )


def build_feedback_prompt(
    *,
    current: LogSummary,
    recent: list[LogSummary],
    reflection: str | None,
    target_skill: str | None,
    skill_names: list[str],
    want_mental: bool,
) -> Prompt:
    system = "\n".join(
        [
            "너는 아마추어 라크로스 선수의 훈련 기록을 보고 피드백하는 코치 보조야.",
            "기술 피드백은 구체적인 드릴·동작 단위로, 멘탈 피드백은 따뜻하지만 과장 없이 써.",
            "의학적·심리학적 진단이나 질환명, 치료·상담 권유 표현은 절대 쓰지 마.",
            "next_skill은 반드시 주어진 기술 목록 중 하나로 쓰고, 맞는 게 없으면 null로 둬.",
            "반말이 아닌 존댓말(~해요)로, 설명 없이 JSON 하나만 출력해.",
        ]
    )
    recent_text = (
        "\n".join(f"{i}. {_fmt(r)}" for i, r in enumerate(recent, start=1)) if recent else "없음"
    )
    reflection_text = f'"{reflection[:1000]}"' if reflection else "없음"
    mental_schema = (
        ',"mental":{"encouragement":"격려 한두 문장","routines":["자신감·집중 회복 루틴 1~3개"]}'
        if want_mental
        else ""
    )
    user = f"""이번 훈련: {_fmt(current)}
- 완료한 드릴의 기술: {", ".join(current.completed_skills) or "없음"}
- 건너뛴 드릴의 기술: {", ".join(current.skipped_skills) or "없음"}
- 훈련 목표: {target_skill or "지정 없음"}
- 소감: {reflection_text}

최근 기록(최대 5회, 최신순):
{recent_text}

기술 목록: {", ".join(skill_names)}

출력 형식:
{{"technical":{{"strengths":["잘한 점 1~3개"],"improvements":["보완점 1~3개"],"next_skill":"기술 목록 중 하나 또는 null","next_suggestion":"다음 훈련 제안 한 문장"}}{mental_schema}}}"""  # noqa: E501
    return Prompt(system=system, user=user)
