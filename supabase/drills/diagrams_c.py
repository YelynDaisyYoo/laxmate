"""Drill diagrams, batch C (base drills 63–110). See diagram_dsl.py for the units."""

from diagram_dsl import D, P, mv, ps, step

RING = [(50, 9), (69, 18), (69, 36), (50, 45), (31, 36), (31, 18)]
PAIRS = [("P1", 20, 18), ("P2", 80, 18), ("P3", 20, 38), ("P4", 80, 38)]
BOX = [(36, 12), (64, 12), (64, 42), (36, 42)]


def ring_players(n: int = 6) -> list:
    return [P(f"P{i + 1}", "a", x, y) for i, (x, y) in enumerate(RING[:n])]


def pairs_players() -> list:
    return [P(i, "a", x, y) for i, x, y in PAIRS]


def lanes(xs: tuple[float, float], ys=(14, 27, 40)) -> list:
    return [P(f"P{i + 1}", "a", xs[0], y) for i, y in enumerate(ys)]


def lane_moves(x: float, ys=(14, 27, 40), dodge: bool = False) -> list:
    return [mv(f"P{i + 1}", x, y, dodge=dodge) for i, y in enumerate(ys)]


DIAGRAMS = {
    "pocket-control-taps": D(
        "open",
        [P("P", "a", 50, 30)],
        [
            step(),
            step(ps("P", "P", via=(50, 22))),
            step(ps("P", "P", via=(42, 24))),
            step(),
        ],
        "제자리에서 스틱을 수평으로 들고 그물 안에서 공을 굴려 감각을 익히는 모습",
        ball="P",
    ),
    "quick-release-wall": D(
        "wall",
        [P("P", "a", 50, 30)],
        [
            step(ps("P", "P", via=(50, 3))),
            step(ps("P", "P", via=(44, 3)), ps("P", "P", via=(56, 3))),
            step(),
            step(ps("P", "P", via=(40, 3))),
        ],
        "벽에서 돌아오는 공을 받는 동작 그대로 다시 던지는 모습",
        ball="P",
    ),
    "gb-angle-approach": D(
        "open",
        [P("P", "a", 30, 40), P("C", "c", 30, 12)],
        [
            step(roll="C", roll_to=(66, 24)),
            step(mv("P", 58, 26, via=(46, 36))),
            step(mv("P", 64, 24), scoop="P"),
            step(mv("P", 52, 16)),
        ],
        "옆으로 굴러가는 공을 예측해 비스듬히 뛰어 들어가 줍는 모습",
        ball="C",
    ),
    "gb-through-traffic": D(
        "open",
        [
            P("A1", "a", 36, 20),
            P("A2", "a", 58, 18),
            P("A3", "a", 44, 36),
            P("A4", "a", 62, 34),
            P("A5", "a", 86, 27),
        ],
        [
            step(
                mv("A1", 42, 26), mv("A2", 52, 24), mv("A3", 50, 32), mv("A4", 58, 30)
            ),
            step(
                mv("A2", 74, 22),
                scoop="A2",
            ),
            step(ps("A2", "A5")),
            step(mv("A3", 22, 36), scoop="A3"),
        ],
        "사각형 안의 여러 공 사이를 걷다가 신호에 공을 줍고 밖의 동료에게 패스하는 모습",
        cones=BOX,
        balls=[(46, 22), (56, 23), (40, 32), (52, 38), (60, 28), (48, 30)],
    ),
    "gb-scoop-pass-circuit": D(
        "open",
        [
            P("A1", "a", 26, 8),
            P("A2", "a", 74, 8),
            P("A3", "a", 74, 46),
            P("A4", "a", 26, 46),
        ],
        [
            step(roll="A1", roll_to=(52, 14)),
            step(mv("A2", 54, 14), scoop="A2"),
            step(mv("A2", 60, 14), ps("A2", "A3")),
            step(mv("A1", 50, 8)),
        ],
        "사각형 콘을 돌며 공을 굴리고, 줍고, 다음 콘으로 패스하는 순환 모습",
        cones=[(22, 4), (78, 4), (78, 50), (22, 50)],
        ball="A1",
    ),
    "contested-gb-pairs": D(
        "open",
        [P("C", "c", 50, 46), P("A1", "a", 44, 40), P("B1", "b", 56, 40)],
        [
            step(roll="C", roll_to=(50, 22)),
            step(mv("A1", 49, 27), mv("B1", 54, 28)),
            step(mv("A1", 44, 10), scoop="A1"),
            step(),
        ],
        "코치가 굴린 공을 두 선수가 다투고 먼저 몸을 넣은 선수가 줍고 빠지는 모습",
        ball="C",
    ),
    "gb-to-outlet-race": D(
        "open",
        [
            P("A1", "a", 10, 16),
            P("A2", "a", 62, 16),
            P("B1", "b", 10, 40),
            P("B2", "b", 62, 40),
        ],
        [
            step(mv("A1", 33, 16), mv("B1", 33, 40), scoop="A1"),
            step(ps("A1", "A2"), mv("A1", 58, 16)),
            step(
                drop=["A2"],
            ),
            step(mv("A2", 10, 22, via=(40, 26))),
        ],
        "두 팀이 나란히 공을 줍고 앞의 동료에게 패스한 뒤 그 자리로 뛰는 릴레이",
        balls=[(34, 16), (34, 40)],
    ),
    "one-hand-gb": D(
        "open",
        [P("P", "a", 12, 27)],
        [
            step(mv("P", 28, 27)),
            step(mv("P", 32, 27), scoop="P"),
            step(mv("P", 42, 20)),
            step(mv("P", 52, 27), drop=["P"]),
        ],
        "한 손으로 스틱 목을 잡고 달려가 공을 한 번에 걷어 올리는 모습",
        balls=[(34, 27), (56, 27), (78, 27)],
    ),
    "pass-catch-stations": D(
        "open",
        [
            P("A1", "a", 24, 14),
            P("A2", "a", 76, 14),
            P("A3", "a", 76, 40),
            P("A4", "a", 24, 40),
        ],
        [
            step(),
            step(ps("A1", "A1", via=(24, 4)), ps("A3", "A3", via=(66, 36))),
            step(
                mv("A1", 70, 14), mv("A2", 70, 40), mv("A3", 30, 40), mv("A4", 30, 14)
            ),
            step(),
        ],
        "네 곳의 스테이션을 2분씩 돌고 신호에 시계 방향으로 이동하는 모습",
        cones=[(14, 6), (86, 6), (86, 48), (14, 48)],
        ball=["A1", "A3"],
    ),
    "catch-throw-footwork": D(
        "open",
        [P("P1", "a", 26, 27), P("P2", "a", 74, 27)],
        [
            step(ps("P2", "P1"), mv("P1", 28, 30)),
            step(ps("P1", "P2")),
            step(),
            step(ps("P2", "P1")),
        ],
        "공을 받는 순간 발을 내디디고 몸통을 돌리며 던지는 2인 패스",
        ball="P2",
    ),
    "partner-quick-sticks": D(
        "open",
        [P("P1", "a", 36, 27), P("P2", "a", 64, 27)],
        [
            step(ps("P1", "P2"), ps("P2", "P1")),
            step(ps("P1", "P2"), ps("P2", "P1")),
            step(mv("P1", 32, 27), mv("P2", 68, 27)),
            step(ps("P1", "P2")),
        ],
        "가까운 거리에서 크래들 없이 받자마자 돌려주는 2인 퀵스틱",
        ball="P1",
    ),
    "wall-ball-100": D(
        "wall",
        [P("P", "a", 50, 32)],
        [
            step(ps("P", "P", via=(42, 3)), ps("P", "P", via=(58, 3))),
            step(),
            step(),
            step(),
        ],
        "정해진 순서로 벽 패스 100개를 하고 시간을 재는 모습",
        ball="P",
    ),
    "ladder-catch-pass": D(
        "open",
        [P("P", "a", 20, 30), P("F", "a", 50, 12)],
        [
            step(mv("P", 40, 30)),
            step(mv("P", 54, 30), ps("F", "P"), ps("P", "F")),
            step(mv("P", 80, 30), ps("F", "P")),
            step(mv("P", 20, 40, via=(50, 48))),
        ],
        "사다리를 빠른 발로 통과하며 옆의 패서와 패스를 주고받는 모습",
        cones=[(24, 34), (32, 34), (40, 34), (48, 34), (56, 34), (64, 34), (72, 34)],
        ball="F",
    ),
    "decision-pass-colors": D(
        "open",
        [
            P("A", "a", 50, 27),
            P("B1", "c", 50, 6),
            P("B2", "c", 80, 27),
            P("B3", "c", 50, 48),
            P("B4", "c", 20, 27),
        ],
        [
            step(ps("B4", "A")),
            step(),
            step(ps("A", "B2")),
            step(mv("A", 50, 40), mv("B3", 50, 27)),
        ],
        "가운데 선수가 공을 받기 직전 코치가 외친 색의 동료에게 바로 패스하는 모습",
        ball="B4",
    ),
    "pass-under-pressure-2v1": D(
        "open",
        [P("A1", "a", 34, 20), P("A2", "a", 66, 34), P("D1", "b", 44, 24)],
        [
            step(ps("A1", "A2")),
            step(mv("D1", 60, 32), mv("A1", 30, 34), ps("A2", "A1")),
            step(mv("D1", 36, 32), mv("A2", 70, 16), ps("A1", "A2")),
            step(),
        ],
        "칸 안에서 공격 두 명이 압박하는 수비 한 명을 피해 패스를 이어 가는 모습",
        cones=[(22, 8), (78, 8), (78, 46), (22, 46)],
        ball="A1",
    ),
    "hand-speed-juggle": D(
        "wall",
        [P("P", "a", 50, 26)],
        [
            step(ps("P", "P", via=(46, 3))),
            step(ps("P", "P", via=(54, 3))),
            step(ps("P", "P", via=(46, 3)), ps("P", "P", via=(54, 3))),
            step(),
        ],
        "공 두 개로 벽에 번갈아 던지고 받으며 손 속도를 높이는 모습",
        ball=["P", "P"],
    ),
    "weak-hand-only-scrimmage": D(
        "open",
        [
            P("A1", "a", 30, 16),
            P("A2", "a", 54, 12),
            P("A3", "a", 44, 40),
            P("B1", "b", 38, 22),
            P("B2", "b", 60, 22),
            P("B3", "b", 52, 34),
        ],
        [
            step(ps("A1", "A2")),
            step(mv("A3", 70, 36), ps("A2", "A3")),
            step(mv("B3", 64, 32)),
            step(),
        ],
        "골대 없이 약한 손만으로 패스를 이어 가는 3대3 경기",
        cones=[(18, 4), (82, 4), (82, 50), (18, 50)],
        ball="A1",
    ),
    "off-ball-get-open": D(
        "open",
        [P("F", "a", 22, 27), P("A1", "a", 66, 20), P("D1", "b", 62, 28)],
        [
            step(mv("A1", 62, 24)),
            step(mv("A1", 72, 10)),
            step(ps("F", "A1")),
            step(),
        ],
        "받는 선수가 수비 쪽으로 들어갔다가 반대로 빠지며 패스를 받는 모습",
        ball="F",
    ),
    "box-cradle-shield": D(
        "open",
        [P("A1", "a", 50, 27), P("D1", "b", 40, 22)],
        [
            step(mv("A1", 56, 30)),
            step(mv("D1", 50, 24)),
            step(mv("A1", 58, 36), mv("D1", 52, 30)),
            step(),
        ],
        "작은 사각형 안에서 크래들로 공을 지키고 수비가 스틱으로 노리는 모습",
        cones=[(36, 14), (64, 14), (64, 42), (36, 42)],
        ball="A1",
    ),
    "throw-on-the-run": D(
        "open",
        [P("P1", "a", 8, 18), P("P2", "a", 8, 38)],
        [
            step(mv("P1", 86, 18), mv("P2", 86, 38)),
            step(ps("P1", "P2")),
            step(mv("P1", 10, 38, via=(96, 28)), mv("P2", 10, 18, via=(94, 30))),
            step(ps("P2", "P1")),
        ],
        "두 명이 나란히 달리며 패스를 주고받고 끝에서 자리를 바꾸는 모습",
        ball="P1",
    ),
    "catch-shield-turn": D(
        "open",
        [
            P("F", "a", 20, 27),
            P("A1", "a", 52, 27),
            P("D1", "b", 60, 27),
            P("A2", "a", 82, 12),
        ],
        [
            step(),
            step(ps("F", "A1"), mv("A1", 54, 22)),
            step(ps("A1", "A2")),
            step(),
        ],
        "등 뒤에 수비를 두고 공을 받는 순간 빈 쪽으로 돌아서 다음 동료에게 패스하는 모습",
        ball="F",
    ),
    "raise-activate-mobilize": D(
        "open",
        lanes((10, 10)),
        [step(*lane_moves(88)), step(), step(), step(*lane_moves(12))],
        "조깅과 근육 깨우기, 가동성 운동 뒤 스트라이드로 몸을 데우는 모습",
        cones=[(6, 6), (94, 6)],
    ),
    "stick-skills-warmup-circle": D(
        "open",
        ring_players(),
        [
            step(ps("P1", "P4")),
            step(ps("P4", "P6"), ps("P2", "P5")),
            step(),
            step(ps("P6", "P3")),
        ],
        "원으로 서서 이름을 부르고 건너편 사람에게 패스하는 모습",
        ball=["P1", "P2"],
    ),
    "dynamic-lacrosse-flow": D(
        "open",
        lanes((10, 10)),
        [
            step(*lane_moves(60)),
            step(*lane_moves(14, dodge=True)),
            step(*lane_moves(60)),
            step(*lane_moves(90)),
        ],
        "레인을 따라 드롭스텝, 닷지 스텝, 몸통 회전 걷기로 몸을 푸는 모습",
    ),
    "partner-mobility": D(
        "open",
        [P("P1", "a", 44, 27), P("P2", "a", 56, 27)],
        [
            step(),
            step(ps("P1", "P2", via=(50, 18)), ps("P2", "P1", via=(50, 36))),
            step(),
            step(),
        ],
        "두 명이 스틱을 함께 잡고 몸통 회전과 가동성 운동을 하는 모습",
        ball="P1",
    ),
    "reaction-start-warmup": D(
        "open",
        lanes((20, 20)),
        [step(), step(*lane_moves(56)), step(*lane_moves(22)), step()],
        "여러 자세에서 신호를 기다렸다가 5m 앞 콘까지 전력 출발하는 모습",
        cones=[(60, 14), (60, 27), (60, 40)],
    ),
    "solo-activation-routine": D(
        "wall",
        [P("P", "a", 50, 36)],
        [
            step(),
            step(ps("P", "P", via=(50, 22))),
            step(),
            step(ps("P", "P", via=(44, 3)), ps("P", "P", via=(56, 3))),
        ],
        "혼자 크래들, 셀프 토스, 벽 패스로 몸과 손을 깨우는 모습",
        ball="P",
    ),
    "goalie-included-warmup": D(
        "half",
        [
            P("G", "a", 50, 37),
            P("S1", "b", 50, 16),
            P("S2", "b", 42, 12),
            P("O", "c", 16, 30),
        ],
        [
            step(ps("S1", "G")),
            step(),
            step(ps("G", "O")),
            step(mv("S1", 58, 10)),
        ],
        "슈터들이 골리가 받기 쉽게 차례로 던지고 골리가 아웃렛으로 넘기는 워밍업",
        ball=["S1", "S2"],
    ),
    "breathing-reset": D(
        "open",
        ring_players(4),
        [step(), step(), step(), step()],
        "편하게 누워 천천히 호흡을 고르는 모습",
    ),
    "foam-roll-cooldown": D(
        "open",
        ring_players(4),
        [step(), step(), step(), step()],
        "폼롤러로 다리와 엉덩이, 등을 차례로 푸는 모습",
    ),
    "walk-and-talk-review": D(
        "open",
        [P("P1", "a", 12, 46), P("P2", "a", 18, 46)],
        [
            step(mv("P1", 80, 46), mv("P2", 86, 46)),
            step(mv("P1", 86, 14, via=(88, 44)), mv("P2", 92, 20, via=(94, 46))),
            step(mv("P1", 30, 8), mv("P2", 36, 8)),
            step(mv("P1", 10, 30, via=(10, 10)), mv("P2", 16, 30, via=(16, 10))),
        ],
        "두 명이 코트 둘레를 천천히 걸으며 오늘 훈련을 이야기하는 모습",
    ),
    "cooldown-wall-touches": D(
        "wall",
        [P("P", "a", 50, 34)],
        [
            step(ps("P", "P", via=(44, 3)), ps("P", "P", via=(56, 3))),
            step(ps("P", "P", via=(50, 3))),
            step(mv("P", 76, 40)),
            step(),
        ],
        "벽에 가볍게 패스하고 걸으며 숨을 고르는 마무리",
        ball="P",
    ),
    "hip-mobility-flow": D(
        "open",
        ring_players(4),
        [step(), step(), step(), step()],
        "매트 위에서 고관절 가동성 동작을 차례로 하는 모습",
    ),
    "partner-stretch-cooldown": D(
        "open",
        [P("P1", "a", 40, 27), P("P2", "a", 56, 27)],
        [step(), step(), step(), step(mv("P1", 56, 27), mv("P2", 40, 27))],
        "두 명이 서로 도와 스트레칭하고 역할을 바꾸는 모습",
    ),
    "visual-reaction-warmup": D(
        "open",
        [P("P1", "a", 30, 27), P("P2", "c", 70, 27)],
        [
            step(roll="P2", roll_to=(38, 18)),
            step(mv("P1", 37, 19), scoop="P1"),
            step(mv("P1", 30, 27), mv("P2", 30, 27)),
            step(mv("P2", 60, 27)),
        ],
        "짝이 신호 없이 굴리거나 띄운 공에 보고 반응해 처리하는 모습",
        ball=["P2", "P2"],
    ),
    "goalie-solo-warmup": D(
        "wall",
        [P("G", "a", 40, 34)],
        [
            step(mv("G", 60, 34)),
            step(ps("G", "G", via=(56, 3))),
            step(ps("G", "G", via=(62, 3))),
            step(ps("G", "G", via=(80, 14))),
        ],
        "골리가 혼자 아크 스텝을 밟고 벽에 던져 높이별로 받는 모습",
        ball="G",
    ),
    "team-huddle-goals": D(
        "open",
        [
            P("C", "c", 50, 27),
            *[P(f"P{i + 1}", "a", x, y) for i, (x, y) in enumerate(RING)],
        ],
        [step(), step(), step(), step()],
        "둥글게 모여 오늘 주제와 팀 목표를 정하는 모습",
    ),
    "game-speed-activation": D(
        "open",
        [
            P("A1", "a", 30, 14),
            P("A2", "a", 46, 38),
            P("A3", "a", 62, 14),
            P("D1", "b", 46, 22),
        ],
        [
            step(ps("A1", "A3"), mv("A2", 54, 36)),
            step(mv("D1", 54, 18), ps("A3", "A2")),
            step(mv("A1", 88, 10), mv("A2", 88, 40), ps("A2", "A1")),
            step(),
        ],
        "움직이며 패스, 짧은 킵어웨이, 신호에 맞춘 질주로 경기 속도를 끌어올리는 모습",
        ball="A1",
    ),
    "pre-game-primer": D(
        "full",
        [
            P("G", "a", 12, 27),
            P("A1", "a", 30, 12),
            P("A2", "a", 30, 42),
            P("A3", "a", 40, 27),
            P("S", "b", 26, 27),
        ],
        [
            step(),
            step(shot="S", shot_to=(9, 25)),
            step(ps("G", "A1"), mv("A1", 50, 8), mv("A2", 52, 44)),
            step(),
        ],
        "경기 전 몸풀기, 골리 워밍업, 클리어 패턴 확인을 차례로 하는 모습",
        ball=["S", "G"],
    ),
    "light-shooting-warmup": D(
        "half",
        [P("A1", "a", 44, 14)],
        [
            step(shot="A1"),
            step(mv("A1", 30, 20), shot="A1"),
            step(mv("A1", 62, 18), shot="A1", shot_to=(46, 42)),
            step(),
        ],
        "골대 앞 10m에서 힘을 조절하며 가볍게 슈팅하는 워밍업",
        ball=["A1", "A1", "A1"],
    ),
    "cone-reaction-box": D(
        "open",
        [P("P", "a", 50, 27)],
        [step(), step(mv("P", 64, 14)), step(mv("P", 50, 27)), step(mv("P", 36, 40))],
        "네 모서리 번호 콘 중 외친 번호를 터치하고 가운데로 돌아오는 모습",
        cones=[(36, 12), (66, 12), (66, 42), (36, 42)],
    ),
    "shuttle-505": D(
        "open",
        [P("P", "a", 8, 27)],
        [step(mv("P", 64, 27)), step(mv("P", 40, 32)), step(), step()],
        "10m 가속 뒤 전환선에서 돌아 5m를 질주하는 방향 전환 측정",
        cones=[(8, 20), (64, 20), (40, 20)],
    ),
    "ladder-footwork-series": D(
        "open",
        [P("P", "a", 14, 27)],
        [
            step(mv("P", 84, 27)),
            step(mv("P", 14, 27)),
            step(mv("P", 84, 20)),
            step(mv("P", 14, 27, dodge=True)),
        ],
        "사다리를 여러 발 패턴으로 빠르게 통과하는 모습",
        cones=[(24, 32), (32, 32), (40, 32), (48, 32), (56, 32), (64, 32), (72, 32)],
    ),
    "mirror-sprint-pairs": D(
        "open",
        [P("L", "b", 50, 18), P("F", "a", 50, 34)],
        [
            step(mv("L", 32, 18), mv("F", 32, 34)),
            step(mv("L", 68, 18), mv("F", 68, 34)),
            step(mv("L", 90, 18), mv("F", 86, 30)),
            step(mv("L", 50, 34), mv("F", 50, 18)),
        ],
        "리더를 거울처럼 따라가다 신호에 앞으로 질주하는 리더를 쫓는 모습",
    ),
    "tempo-runs-cradle": D(
        "full",
        [P("P", "a", 20, 46)],
        [step(mv("P", 82, 46)), step(mv("P", 20, 50, via=(50, 54))), step(), step()],
        "코트 길이를 70% 속도로 크래들하며 뛰고 걸어서 돌아오는 모습",
        ball="P",
    ),
    "sixes-shift-intervals": D(
        "full",
        [P("P", "a", 8, 46)],
        [step(mv("P", 50, 46)), step(mv("P", 22, 40)), step(mv("P", 80, 46)), step()],
        "타이머에 맞춰 코트를 왕복하며 방향 전환 질주를 반복하는 모습",
    ),
    "deceleration-drills": D(
        "open",
        lanes((14, 14)),
        [step(*lane_moves(56)), step(), step(*lane_moves(16)), step()],
        "5m 가속한 뒤 세 걸음 안에 멈추는 감속 연습",
        cones=[(42, 8), (42, 46)],
    ),
    "hurdle-hops": D(
        "open",
        [P("P", "a", 14, 27)],
        [step(mv("P", 84, 27)), step(mv("P", 14, 27)), step(mv("P", 84, 22)), step()],
        "미니 허들을 두 발, 한 발, 옆으로 넘는 모습",
        cones=[(28, 30), (40, 30), (52, 30), (64, 30), (76, 30)],
    ),
}
