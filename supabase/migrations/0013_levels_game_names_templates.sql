-- 0013: 화면 시안에 맞춘 데이터
--   1) 실력 4단계: 입문(novice)을 초급 앞에 추가
--   2) 게임 구간: 워밍업·메인·게임·쿨다운 (게임형 드릴이 조건에 맞을 때만 생김)
--   3) 드릴 한글 이름(name_ko). 진행 방법(steps)은 문자열 또는 {"title","text"} 객체를 담는다
--   4) 훈련 템플릿: 저장한 훈련을 템플릿으로 표시해 새 훈련의 출발점으로 쓴다
-- 새 enum 값은 이 파일 안에서 쓰지 않는다(같은 트랜잭션에서는 쓸 수 없음).

alter type experience_level add value if not exists 'novice' before 'beginner';
alter type drill_phase add value if not exists 'game' after 'main';

alter table drills
  add column if not exists name_ko text check (name_ko is null or char_length(name_ko) between 1 and 60);

alter table training_sessions
  add column if not exists is_template boolean not null default false;
create index if not exists training_sessions_templates
  on training_sessions (team_id, updated_at desc) where is_template;
