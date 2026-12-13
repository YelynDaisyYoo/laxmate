-- 0011: 새 훈련 폼(v2)의 조건을 훈련에 함께 저장한다.
-- 부분 재생성은 저장된 조건으로 다시 돌리므로, 폼에서 고른 값이 빠지면 결과가 달라진다.
--   focus_areas       집중 영역 (최대 2개)
--   max_contact       고른 접촉 수준. 리그 규칙보다 높게는 적용되지 않음 (서버 엔진이 낮은 쪽을 씀)
--   include_weak_hand 약한 손 드릴 포함
--   dominant_hand     훈련을 만들 때 기준이 된 주 사용 손
--   experience        훈련을 만들 때 기준이 된 경험 수준 (팀 운영진 누가 다시 만들어도 같은 기준)

alter table training_sessions
  add column focus_areas       drill_area[] not null default '{}'
    check (cardinality(focus_areas) <= 2),
  add column max_contact       contact_level,
  add column include_weak_hand boolean not null default false,
  add column dominant_hand     dominant_hand,
  add column experience        experience_level;
