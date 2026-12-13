"""드릴 300개 빌드: 기본 드릴 + 변형 → 검증 → seed SQL, JSON, 검수 목록.

사용: python3 supabase/drills/build.py
결과:
  supabase/seed/drills_v2.sql    0006 다음에 실행 (여러 번 실행해도 안전)
  supabase/drills/drills.json    전체 데이터
  supabase/drills/REVIEW.md      검수 목록
"""
import collections, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from model import D  # noqa: E402,F401
from sources import SOURCES, THEMES  # noqa: E402
from v1_map import V1  # noqa: E402
import new_a, new_b, new_c  # noqa: E402

# 기획서 '1차 300개 배분' (클리어·라이드는 합쳐 25)
TARGET = {"fundamentals": 75, "offense": 55, "defense": 45, "warmup_recovery": 30, "agility": 25,
          "clear": 13, "ride": 12, "goalie": 20, "game": 20, "draw_faceoff": 5}
AREA_KO = {"fundamentals": "기본기", "offense": "공격", "defense": "수비", "warmup_recovery": "워밍업·회복",
           "agility": "어질리티·컨디셔닝", "clear": "클리어", "ride": "라이드", "goalie": "골리",
           "game": "게임형", "draw_faceoff": "드로우·페이스오프"}
SKILLS = ["워밍업", "쿨다운", "스틱워크", "패스·캐치", "그라운드볼", "슈팅", "1:1 공격", "1:1 수비", "트랜지션",
          "팀 공격", "골리", "컨디셔닝", "라이드", "드로우·페이스오프", "오프볼 움직임"]
BUCKETS = [("1인", 1, 1), ("2~3인", 2, 3), ("4~6인", 4, 6), ("7인 이상", 7, 99)]
# 2026-12-13 사용자가 300개 전체 승인. 새로 추가하는 드릴은 다시 "draft"로 시작하도록 바꿀 것
NEW_REVIEW = "approved"
LEVEL_TO_DIFF = {1: "beginner", 2: "beginner", 3: "intermediate", 4: "advanced", 5: "advanced"}


def v1_bases():
    raw = json.load(open(os.path.join(HERE, "v1-seed-data.json")))["drills"]
    out = []
    for x in raw:
        area, level, themes, setup, equip, hand, e, h = V1[x["key"]]
        out.append(dict(
            key=x["key"], name=x["name"], area=area, skills=x["skills"], level=level,
            min_players=x["min_players"], max_players=x["max_players"], default_minutes=x["default_minutes"],
            space_required=x["space_required"], contact_level=x["contact_level"], purpose=x["purpose"],
            setup=setup, steps=x["steps"], coaching_points=[x["cautions"]] if x.get("cautions") else [],
            common_mistakes=[], theme_keys=themes, equipment=equip, requires_goalie=x["requires_goalie"],
            goals_required=x["goals_required"], balls_required=x["balls_required"], hand=hand, e=e, h=h,
            gender_scope=x.get("gender_scope") or "common", pairs=[], review="approved", origin="v1",
            cautions=x.get("cautions"),
        ))
    return out


def new_bases():
    out = []
    for mod in (new_a, new_b, new_c):
        for v in vars(mod).values():
            if isinstance(v, list) and v and isinstance(v[0], dict) and "key" in v[0]:
                for d in v:
                    out.append(dict(d, review=NEW_REVIEW, origin="v2", cautions=None))
    return out


def make_variant(base, kind):
    v = {k: val for k, val in base.items() if k not in ("e", "h", "pairs")}
    v["base_key"] = base["key"]
    v["review"] = NEW_REVIEW
    v["origin"] = "variant"
    v["from_v1"] = base["origin"] == "v1"
    if kind == "left":
        v["key"] = base["key"] + "-left"
        v["name"] = base["name"] + " (Left Hand)"
        v["hand"] = "left"
        v["stage"] = "standard"
        v["purpose"] = base["purpose"] + " (왼손 위 그립으로 진행)"
        v["steps"] = ["모든 동작을 왼손이 위로 가는 그립으로 진행(왼손잡이는 오른손 위)"] + base["steps"]
        v["coaching_points"] = base["coaching_points"] + ["오른손 버전과 같은 횟수를 채우고 성공률을 비교"]
        return v
    spec = base["e"] if kind == "easy" else base["h"]
    text, over = (spec if isinstance(spec, tuple) else (spec, {}))
    v["key"] = base["key"] + ("-easy" if kind == "easy" else "-hard")
    v["name"] = base["name"] + (" (Easy)" if kind == "easy" else " (Hard)")
    v["stage"] = kind
    v["hand"] = None
    v["level"] = max(1, base["level"] - 1) if kind == "easy" else min(5, base["level"] + 1)
    label = "쉬운 변형" if kind == "easy" else "어려운 변형"
    v["purpose"] = base["purpose"] + f" ({label})"
    v["steps"] = [f"{label}: {text}"] + base["steps"]
    v.update({"min_players": over.get("min", base["min_players"]), "max_players": over.get("max", base["max_players"])})
    return v


def covers(d, lo, hi):
    return d["min_players"] <= hi and d["max_players"] >= lo


def build():
    bases = v1_bases() + new_bases()
    keys = collections.Counter(b["key"] for b in bases)
    dup = [k for k, n in keys.items() if n > 1]
    assert not dup, f"중복 key: {dup}"

    drills = []
    for b in bases:
        b = dict(b)
        b.setdefault("stage", "standard")
        b["base_key"] = None
        b["hand"] = "right" if b.get("hand") is True else None
        drills.append(b)

    # 영역별 변형 선택: 비어 있는 난이도 → 왼손 → 어려운 → 쉬운 순서
    for area, target in TARGET.items():
        area_bases = [b for b in drills if b["area"] == area and b["base_key"] is None]
        need = target - len(area_bases)
        assert need >= 0, f"{area}: 기본 드릴이 목표보다 많음 ({len(area_bases)} > {target})"
        cands = []
        for b in area_bases:
            if b["hand"] == "right":
                cands.append(("left", b))
            if b.get("h"):
                cands.append(("hard", b))
            if b.get("e"):
                cands.append(("easy", b))
        chosen = []
        have_levels = {b["level"] for b in area_bases}
        for lvl in range(1, 6):
            if lvl in have_levels or len(chosen) >= need:
                continue
            for kind, b in cands:
                if (kind, b["key"]) in [(k, x["key"]) for k, x in chosen]:
                    continue
                nl = min(5, b["level"] + 1) if kind == "hard" else max(1, b["level"] - 1) if kind == "easy" else b["level"]
                if nl == lvl:
                    chosen.append((kind, b)); have_levels.add(lvl); break
        order = {"left": 0, "hard": 1, "easy": 2}
        for kind, b in sorted(cands, key=lambda c: (order[c[0]], c[1]["key"])):
            if len(chosen) >= need:
                break
            if (kind, b["key"]) not in [(k, x["key"]) for k, x in chosen]:
                chosen.append((kind, b))
        assert len(chosen) == need, f"{area}: 변형 후보 부족 ({len(chosen)}/{need})"
        for kind, b in chosen:
            drills.append(make_variant(b, kind))

    # 손 변형을 만들지 않은 기본 드릴은 hand를 비움 (오른손·왼손이 쌍으로만 존재하도록)
    lefts = {d["base_key"] for d in drills if d.get("hand") == "left"}
    for d in drills:
        if d["base_key"] is None and d["hand"] == "right" and d["key"] not in lefts:
            d["hand"] = None
    return drills


def validate(drills):
    errs = []
    theme_keys = {t[0] for t in THEMES}
    by_key = {d["key"]: d for d in drills}
    if len(drills) != 300:
        errs.append(f"전체 {len(drills)}개 (목표 300)")
    cnt = collections.Counter(d["area"] for d in drills)
    for a, t in TARGET.items():
        if cnt[a] != t:
            errs.append(f"{a}: {cnt[a]}개 (목표 {t})")
    solo = sum(1 for d in drills if d["min_players"] == 1)
    if solo < 60:
        errs.append(f"1인 드릴 {solo}개 (60개 이상 필요)")
    for a in TARGET:
        ds = [d for d in drills if d["area"] == a]
        for name, lo, hi in BUCKETS:
            if not any(covers(d, lo, hi) for d in ds):
                errs.append(f"{a}: 인원 구간 {name} 없음")
        missing = set(range(1, 6)) - {d["level"] for d in ds}
        if missing:
            errs.append(f"{a}: 난이도 {sorted(missing)} 없음")
    for d in drills:
        k = d["key"]
        if not all(s in SKILLS for s in d["skills"]):
            errs.append(f"{k}: 모르는 기술 태그 {d['skills']}")
        if not set(d["theme_keys"]) <= theme_keys:
            errs.append(f"{k}: 모르는 주제 {d['theme_keys']}")
        if d["min_players"] > d["max_players"]:
            errs.append(f"{k}: 인원 범위")
        if len(d["steps"]) < 3 or not d["coaching_points"] or not d["purpose"]:
            errs.append(f"{k}: 내용 부족")
        if d["origin"] != "v1" and not d.get("from_v1") and not d["common_mistakes"]:
            errs.append(f"{k}: 흔한 실수 없음")
        if d["requires_goalie"] and "골리 장비" not in d["equipment"]:
            errs.append(f"{k}: 골리 필요하지만 장비 목록에 골리 장비 없음")
        if d.get("hand") == "left":
            base = by_key.get(d["base_key"])
            if not base or base["hand"] != "right":
                errs.append(f"{k}: 오른손 짝 없음")
        if d.get("hand") == "right" and f"{k}-left" not in by_key:
            errs.append(f"{k}: 왼손 짝 없음")
        if d["base_key"] and d["base_key"] not in by_key:
            errs.append(f"{k}: 기본 드릴 없음")
        if d["gender_scope"] == "women" and d["contact_level"] == "full":
            errs.append(f"{k}: 여자 드릴에 full 접촉")
    names = collections.Counter(d["name"] for d in drills)
    errs += [f"이름 중복: {n}" for n, c in names.items() if c > 1]
    return errs


def q(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def uid(key):
    return f"md5('laxmate:{key}')::uuid"


def arr(xs):
    return "array[" + ",".join(q(x) for x in xs) + "]::text[]" if xs else "'{}'::text[]"


def to_sql(drills):
    L = ["-- 자동 생성: supabase/drills/build.py (직접 고치지 말고 drills/*.py를 고친 뒤 다시 빌드)",
         "-- 0006_drill_model_v2.sql 다음에 실행. 여러 번 실행해도 안전(같은 id로 덮어씀).",
         "-- 300개 모두 승인 상태로 들어감(2026-12-13 사용자 검수·승인).",
         "begin;", ""]
    # 기술 태그: v1 seed.sql 없이 새 DB에 바로 넣어도 드릴의 기술 연결이 빠지지 않도록 여기서도 넣음 (id는 v1과 같음)
    L.append("insert into skills (id, name) values")
    L.append(",\n".join(f"  ({i}, {q(n)})" for i, n in enumerate(SKILLS, 1)))
    L.append("on conflict (id) do update set name = excluded.name;\n")
    L.append("insert into drill_sources (key, country, org, title, url, note) values")
    L.append(",\n".join(f"  ({q(s[0])}, {q(s[1])}, {q(s[2])}, {q(s[3])}, {q(s[4])}, {q(s[5])})" for s in SOURCES))
    L.append("on conflict (key) do update set country = excluded.country, org = excluded.org, title = excluded.title, url = excluded.url, note = excluded.note;\n")
    L.append("insert into drill_themes (key, name, description) values")
    L.append(",\n".join(f"  ({q(t[0])}, {q(t[1])}, {q(t[2])})" for t in THEMES))
    L.append("on conflict (key) do update set name = excluded.name, description = excluded.description;\n")
    L.append("delete from drill_theme_sources;")
    L.append("insert into drill_theme_sources (theme_key, source_key) values")
    L.append(",\n".join(f"  ({q(t[0])}, {q(s)})" for t in THEMES for s in t[3]) + ";\n")

    cols = ("id, slug, name, purpose, setup, steps, cautions, coaching_points, common_mistakes, min_players, max_players, "
            "default_minutes, level, contact_level, requires_goalie, goals_required, balls_required, space_required, "
            "format, gender_scope, field_compatible, area, stage, hand, equipment, theme_keys, review_status, difficulty, base_drill_id")
    # 기본 드릴을 먼저 넣어야 변형의 base_drill_id가 걸림. 여러 행을 한 번에 넣어 파일 크기를 줄임
    col_list = [c.strip() for c in cols.split(",")]
    upd = ",\n    ".join(f"{c} = excluded.{c}" for c in col_list[1:] if c != "review_status")
    tail = (f"on conflict (id) do update set\n    {upd},\n"
            "    review_status = case when drills.review_status = 'approved' then drills.review_status else excluded.review_status end;")

    def row(d):
        caut = d.get("cautions") or (" / ".join(d["coaching_points"]) if d["coaching_points"] else None)
        return "  (" + ", ".join([
            uid(d["key"]), q(d["key"]), q(d["name"]), q(d["purpose"]), q(d.get("setup")),
            q(json.dumps(d["steps"], ensure_ascii=False)) + "::jsonb", q(caut),
            q(json.dumps(d["coaching_points"], ensure_ascii=False)) + "::jsonb",
            q(json.dumps(d["common_mistakes"], ensure_ascii=False)) + "::jsonb",
            q(d["min_players"]), q(d["max_players"]), q(d["default_minutes"]), q(d["level"]),
            q(d["contact_level"]) + "::contact_level", q(d["requires_goalie"]), q(d["goals_required"]), q(d["balls_required"]),
            q(d["space_required"]), "'sixes'::lax_format", q(d["gender_scope"]) + "::gender_scope", "false",
            q(d["area"]) + "::drill_area", q(d.get("stage", "standard")) + "::drill_stage",
            (q(d.get("hand")) + "::drill_hand") if d.get("hand") else "null::drill_hand",
            arr(d["equipment"]), arr(d["theme_keys"]), q(d["review"]) + "::review_state",
            q(LEVEL_TO_DIFF[d["level"]]) + "::experience_level",
            uid(d["base_key"]) if d["base_key"] else "null::uuid",
        ]) + ")"

    bases = [d for d in drills if not d["base_key"]]
    variants = [d for d in drills if d["base_key"]]
    for group in (bases[:100], bases[100:], variants):
        if group:
            L.append("-- @@PART")
            L.append(f"insert into drills ({cols}) values\n" + ",\n".join(row(d) for d in group) + "\n" + tail + "\n")
    L.append("")
    L.append("")
    L.append("-- @@PART")
    L.append("delete from drill_skills where drill_id in (select id from drills where slug is not null);")
    L.append("insert into drill_skills (drill_id, skill_id)\nselect d.id, s.id from (values")
    pairs = [f"  ({q(d['key'])}, {q(s)})" for d in drills for s in d["skills"]]
    L.append(",\n".join(pairs))
    L.append(") as v(slug, skill) join drills d on d.slug = v.slug join skills s on s.name = v.skill;\n")
    L.append("delete from drill_links where drill_id in (select id from drills where slug is not null);")
    links = []
    for d in drills:
        if d["base_key"] and d.get("stage") in ("easy", "hard"):
            kind = "easier" if d["stage"] == "easy" else "harder"
            links.append(f"  ({uid(d['base_key'])}, {uid(d['key'])}, '{kind}')")
            links.append(f"  ({uid(d['key'])}, {uid(d['base_key'])}, '{'harder' if kind == 'easier' else 'easier'}')")
    if links:
        L.append("insert into drill_links (drill_id, linked_id, kind) values\n" + ",\n".join(links) + "\non conflict do nothing;")
    L.append("\ncommit;")
    return "\n".join(L) + "\n"


def to_review(drills):
    by_area = collections.defaultdict(list)
    for d in drills:
        by_area[d["area"]].append(d)
    cnt_review = collections.Counter(d["review"] for d in drills)
    L = ["# 드릴 300개 검수 목록", "",
         "자동 생성 파일(`build.py`). 고칠 때는 `new_a.py`·`new_b.py`·`new_c.py`·`v1_map.py`를 수정하고 다시 빌드.", "",
         f"- 승인(v1): {cnt_review['approved']}개 / 검수 전(draft): {cnt_review['draft']}개",
         "- 2026-12-13 사용자가 300개 전체를 승인함. 승인된 드릴만 훈련 생성에 쓰임",
         "- 특히 확인: 접촉 수준(`limited`/`full`), 남자·여자 전용 드릴, 골리 드릴의 안전 문구", "",
         "## 근거 주제", ""]
    src = {s[0]: s for s in SOURCES}
    for t in THEMES:
        refs = ", ".join(f"[{src[k][2]}]({src[k][4]})" for k in t[3])
        L.append(f"- **{t[1]}**: {t[2]} — {refs}")
    L.append("")
    for a in TARGET:
        ds = sorted(by_area[a], key=lambda d: (d["base_key"] or d["key"], d["base_key"] is not None, d["key"]))
        L.append(f"## {AREA_KO[a]} ({len(ds)}개)\n")
        L.append("| 상태 | 이름 | 난이도 | 인원 | 시간 | 접촉 | 대상 | 변형 |")
        L.append("|---|---|---|---|---|---|---|---|")
        for d in ds:
            var = {"easy": "쉬움", "hard": "어려움"}.get(d.get("stage"), "왼손" if d.get("hand") == "left" else "기본")
            st = "승인" if d["review"] == "approved" else "검수 전"
            g = {"common": "공통", "men": "남자", "women": "여자"}[d["gender_scope"]]
            L.append(f"| {st} | {d['name']} | {d['level']} | {d['min_players']}~{d['max_players']} | {d['default_minutes']}분 | {d['contact_level']} | {g} | {var} |")
        L.append("")
    return "\n".join(L)


def main():
    drills = build()
    errs = validate(drills)
    solo = sum(1 for d in drills if d["min_players"] == 1)
    print(f"드릴 {len(drills)}개, 1인 {solo}개, 기본 {sum(1 for d in drills if not d['base_key'])}개, 변형 {sum(1 for d in drills if d['base_key'])}개")
    print("영역:", dict(collections.Counter(d["area"] for d in drills)))
    if errs:
        print("검증 실패:\n  " + "\n  ".join(errs))
        sys.exit(1)
    root = os.path.dirname(HERE)
    os.makedirs(os.path.join(root, "seed"), exist_ok=True)
    clean = [{k: v for k, v in d.items() if k not in ("e", "h", "pairs")} for d in drills]
    json.dump(clean, open(os.path.join(HERE, "drills.json"), "w"), ensure_ascii=False, indent=1)
    sql = to_sql(drills)
    open(os.path.join(root, "seed", "drills_v2.sql"), "w").write(sql.replace("-- @@PART\n", ""))
    # SQL Editor에 나눠 붙일 수 있게 4개로도 저장 (각각 따로 실행해도 되는 단위)
    head, *parts = sql.split("-- @@PART\n")
    head = head.replace("begin;\n", "")
    chunks = [head + parts[0]] + parts[1:]
    chunks[-1] = chunks[-1].replace("\ncommit;", "")
    for i, ch in enumerate(chunks, 1):
        body = ch.strip() + "\n"
        open(os.path.join(root, "seed", f"drills_v2_part{i}.sql"), "w").write(
            f"-- drills_v2 {i}/{len(chunks)}: 앞 번호부터 순서대로 실행\nbegin;\n{body}commit;\n")
    open(os.path.join(HERE, "REVIEW.md"), "w").write(to_review(drills))
    print("검증 통과 → seed/drills_v2.sql, drills/drills.json, drills/REVIEW.md")


if __name__ == "__main__":
    main()
