-- 0012: 훈련 기록 v2 — 진행 모드에서 끝낸 훈련을 남긴다.
--
-- 1) log_drills가 훈련의 드릴 행(session_drills)을 가리키고 있었는데, 훈련을 고치면 그 행을 지우고
--    다시 넣기 때문에 기록이 함께 지워졌다. 이제 기록은 그때의 드릴·구간·시간을 직접 들고 있는다.
--    session_drill_id는 참고용으로만 남기고, 그 행이 지워지면 비운다.
-- 2) 기록에 팀·일정·진행 시간(초)·오프라인 기록 키를 더한다.
--    client_key: 진행 모드가 오프라인에서 만든 기록을 나중에 보낼 때 같은 기록이 두 번 생기지 않게 한다.

-- ── 1. log_drills: 그때의 드릴을 그대로 남김 ─────────────
alter table log_drills
  add column drill_id        uuid references drills (id),
  add column phase           drill_phase,
  add column planned_minutes int check (planned_minutes between 1 and 180),
  add column actual_seconds  int check (actual_seconds between 0 and 21600),
  add column order_index     int;

-- 기존 기록은 지금 남아 있는 훈련 드릴에서 채움
update log_drills ld
   set drill_id = sd.drill_id,
       phase = sd.phase,
       planned_minutes = sd.minutes,
       order_index = sd.order_index
  from session_drills sd
 where sd.id = ld.session_drill_id;

-- 훈련 드릴을 찾을 수 없는 기존 행은 남길 정보가 없으므로 지움
delete from log_drills where drill_id is null;

-- v1 훈련은 order_index를 구간마다 0부터 셌으므로 한 기록 안에서 겹칠 수 있다.
-- 기록마다 워밍업 → 메인 → 쿨다운, 그 안에서 원래 순서로 0부터 다시 번호를 매긴다.
update log_drills ld
   set order_index = r.n
  from (select log_id, session_drill_id,
               (row_number() over (partition by log_id
                  order by array_position(array['warmup','main','cooldown']::drill_phase[], phase),
                           order_index, session_drill_id) - 1)::int as n
          from log_drills) r
 where r.log_id = ld.log_id and r.session_drill_id = ld.session_drill_id;

alter table log_drills drop constraint log_drills_pkey;
alter table log_drills drop constraint log_drills_session_drill_id_fkey;
alter table log_drills alter column session_drill_id drop not null;
alter table log_drills
  add constraint log_drills_session_drill_id_fkey
    foreign key (session_drill_id) references session_drills (id) on delete set null;
alter table log_drills alter column log_id set not null;
alter table log_drills alter column drill_id set not null;
alter table log_drills alter column phase set not null;
alter table log_drills alter column planned_minutes set not null;
alter table log_drills alter column order_index set not null;
alter table log_drills add primary key (log_id, order_index);

-- ── 2. workout_logs: 팀·일정·진행 시간·오프라인 키 ───────
alter table workout_logs
  add column team_id          uuid references teams (id) on delete set null,
  add column schedule_id      uuid references schedules (id) on delete set null,
  add column duration_seconds int check (duration_seconds between 0 and 21600),
  add column client_key       text check (client_key ~ '^[A-Za-z0-9_-]{8,64}$');
create unique index workout_logs_client_key on workout_logs (user_id, client_key) where client_key is not null;
create index on workout_logs (team_id, started_at desc);

-- ── 3. AI 피드백: 근거 기록 수와 만든 방법(규칙·LLM) ────
-- technical·mental은 v1과 같은 모양(jsonb)을 그대로 쓴다.
alter table ai_feedbacks
  add column based_on   int not null default 1 check (based_on between 1 and 10),  -- 근거로 쓴 기록 수
  add column source     text not null default 'rule' check (source in ('rule', 'llm'));
-- 기록 하나에 피드백 하나. v1에서 여러 번 만든 경우 가장 최근 것만 남김
delete from ai_feedbacks a using ai_feedbacks b
 where a.log_id = b.log_id and (a.created_at, a.id) < (b.created_at, b.id);
create unique index ai_feedbacks_one_per_log on ai_feedbacks (log_id);
