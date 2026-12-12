-- 0003: 훈련 생성 시 집중할 기술을 최대 3개까지 저장
-- target_skill_id는 첫 번째 기술로 유지(기존 조회·호환용), 전체 목록은 target_skill_ids에 저장함
-- 배열 원소는 FK를걸 수 없어 서버(/api/sessions)에서 skills 존재 여부를 검증함

alter table training_sessions
  add column if not exists target_skill_ids int[] not null default '{}';

alter table training_sessions
  drop constraint if exists training_sessions_target_skill_ids_max3;
alter table training_sessions
  add constraint training_sessions_target_skill_ids_max3 check (cardinality(target_skill_ids) <= 3);

-- 기존 훈련: 단일 목표를 배열로 옮김
update training_sessions
  set target_skill_ids = array[target_skill_id]
  where target_skill_id is not null and cardinality(target_skill_ids) = 0;
