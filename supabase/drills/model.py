"""드릴 데이터 작성용 도우미. 기본 드릴 하나를 정의하면 build.py가 변형을 만든다."""

def D(key, name, area, skills, level, players, minutes, space, contact,
      purpose, setup, steps, coach, mistakes, themes,
      equip=(), goalie=False, goals=0, balls=1, hand=False, e=None, h=None,
      gender="common", pairs=()):
    """기본 드릴.

    players: (최소, 최대) 인원
    hand: True면 손 변형(왼손) 드릴을 만들 수 있음
    e / h: 쉬운·어려운 변형. "바뀌는 점" 문장, 또는 (문장, {덮어쓸 값}) 튜플
    """
    assert 1 <= level <= 5, key
    assert contact in ("none", "limited", "full"), key
    assert space in ("small", "half", "full"), key
    assert len(steps) >= 3 and coach and themes, key
    return dict(
        key=key, name=name, area=area, skills=list(skills), level=level,
        min_players=players[0], max_players=players[1], default_minutes=minutes,
        space_required=space, contact_level=contact, purpose=purpose, setup=setup,
        steps=list(steps), coaching_points=list(coach), common_mistakes=list(mistakes),
        theme_keys=list(themes), equipment=list(equip), requires_goalie=goalie,
        goals_required=goals, balls_required=balls, hand=hand, e=e, h=h,
        gender_scope=gender, pairs=list(pairs),
    )
