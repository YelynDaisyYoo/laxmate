"""드릴 진행 방법 단계 제목을 DB에 넣는 SQL을 만든다.

드릴 이름은 영어 그대로 쓴다(라크로스 용어는 영어가 익숙함). 한글은 설명(purpose)과 단계 본문에 쓴다.
단계 제목에서도 라크로스 용어는 영어로 바꾼다(TERMS).

사용: python3 supabase/drills/build_ko.py
결과: supabase/seed/drills_ko.sql  (drills_v2 다음에 실행. 여러 번 실행해도 안전)

- 기본 드릴: ko_a/ko_b/ko_c.py의 단계 제목들(튜플 첫 값의 한글 이름은 쓰지 않음)
- 변형: 변형이 앞에 붙인 단계("쉬운 변형: …", 왼손 그립)는 그 문구로 제목을 만든다.
steps는 {"title", "text"} 객체 배열로 바뀐다. API는 문자열과 객체를 모두 읽는다.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from ko_a import KO as A  # noqa: E402
from ko_b import KO as B  # noqa: E402
from ko_c import KO as C  # noqa: E402

KO = {**A, **B, **C}

# 단계 제목의 라크로스 용어: 선수들이 영어로 더 익숙한 말. 긴 것부터 바꾼다.
TERMS = [
    ("드로우·페이스오프", "Draw·Faceoff"), ("페이스오프", "Faceoff"), ("드로우", "Draw"),
    ("그라운드볼", "Ground Ball"), ("크로스핸드", "Cross-hand"), ("퀵스틱", "Quick Stick"),
    ("오버핸드", "Overhand"), ("사이드암", "Sidearm"), ("드롭스텝", "Drop Step"), ("드롭 스텝", "Drop Step"),
    ("백페달", "Backpedal"), ("셔플", "Shuffle"), ("백체크", "Backcheck"), ("클로즈아웃", "Closeout"),
    ("박스아웃", "Box-out"), ("브레이크다운", "Break Down"), ("슬라이드", "Slide"), ("리커버", "Recover"),
    ("클리어", "Clear"), ("라이드", "Ride"), ("아웃렛", "Outlet"), ("크래들", "Cradle"), ("스쿱", "Scoop"),
    ("롱패스", "Long Pass"), ("리드 패스", "Lead Pass"), ("피드", "Feed"), ("스플릿", "Split"),
    ("롤 돌파", "Roll Dodge"), ("페이스 돌파", "Face Dodge"), ("돌파", "Dodge"), ("닷지", "Dodge"),
    ("크리스", "Crease"), ("샷클락", "Shot Clock"), ("포크", "Poke"), ("페이크", "Fake"), ("픽", "Pick"),
    ("디나이", "Deny"), ("셧오프", "Shut-off"), ("킵어웨이", "Keep Away"), ("아크", "Arc"),
    ("월볼", "Wall Ball"), ("스틱워크", "Stick Work"), ("트랜지션", "Transition"),
]


def english_terms(title):
    for ko, en in TERMS:
        title = title.replace(ko, en)
    return title
LEFT_STEP = "모든 동작을 왼손이 위로 가는 그립으로 진행(왼손잡이는 오른손 위)"


def q(s):
    return "'" + s.replace("'", "''") + "'"


def main():
    drills = json.load(open(os.path.join(HERE, "drills.json")))
    by_key = {d["key"]: d for d in drills}
    errors, rows = [], []
    for d in drills:
        base = by_key[d["base_key"]] if d.get("base_key") else d
        if base["key"] not in KO:
            errors.append(f"한글 이름 없음: {base['key']}")
            continue
        _, titles = KO[base["key"]]
        titles = [english_terms(t) for t in titles]
        if len(titles) != len(base["steps"]):
            errors.append(f"단계 수 다름: {base['key']} (제목 {len(titles)}, 단계 {len(base['steps'])})")
            continue
        steps = [{"title": t, "text": s} for t, s in zip(titles, base["steps"])]
        if d is not base:
            kind = "left" if d.get("hand") == "left" else d["stage"]
            extra = d["steps"][0]
            if d["steps"][1:] != base["steps"]:
                errors.append(f"변형 단계가 기본과 다름: {d['key']}")
                continue
            if kind == "left":
                steps = [{"title": "왼손 그립", "text": extra}] + steps
            else:
                label, _, text = extra.partition(": ")
                steps = [{"title": label, "text": text}] + steps
        rows.append(
            f"update drills set steps = {q(json.dumps(steps, ensure_ascii=False))}::jsonb "
            f"where slug = {q(d['key'])};"
        )
    extra_keys = set(KO) - {d["key"] for d in drills if not d.get("base_key")}
    errors += [f"없는 드릴: {k}" for k in sorted(extra_keys)]
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    out = os.path.join(HERE, "..", "seed", "drills_ko.sql")
    with open(out, "w") as f:
        f.write("-- 드릴 진행 방법 단계 제목 (0013 다음, drills_v2 다음에 실행)\n")
        f.write("-- 만든 곳: supabase/drills/build_ko.py — 직접 고치지 말 것\n")
        f.write("begin;\n" + "\n".join(rows) + "\ncommit;\n")
    # The Supabase SQL editor is happier with smaller pastes: the same rows in three parts.
    for n in range(3):
        part = rows[n * 100 : (n + 1) * 100]
        with open(os.path.join(HERE, "..", "seed", f"drills_ko_part{n + 1}.sql"), "w") as f:
            f.write(f"-- drills_ko.sql 나눔 {n + 1}/3 (운영 DB SQL Editor용) — build_ko.py가 만듦\n")
            f.write("begin;\n" + "\n".join(part) + "\ncommit;\n")
    print(f"ok: {len(rows)} drills -> seed/drills_ko.sql (+ part1~3)")


if __name__ == "__main__":
    main()
