-- LaxMate RLS 정책 (공통 규칙: 본인 데이터만 조회·수정·삭제, 드릴 DB는 읽기 전용)

alter table profiles          enable row level security;
alter table teams             enable row level security;
alter table skills            enable row level security;
alter table drills            enable row level security;
alter table drill_skills      enable row level security;
alter table training_sessions enable row level security;
alter table session_drills    enable row level security;
alter table workout_logs      enable row level security;
alter table log_drills        enable row level security;
alter table ai_feedbacks      enable row level security;
alter table schedules         enable row level security;
alter table share_requests    enable row level security;
alter table usage_logs        enable row level security;

-- profiles: 본인만
create policy "profiles_select_own" on profiles for select to authenticated using (id = auth.uid());
create policy "profiles_insert_own" on profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles_update_own" on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- teams: 이름 목록은 모두 조회, 등록은 본인 명의로
create policy "teams_select_all" on teams for select to authenticated using (true);
create policy "teams_insert_self" on teams for insert to authenticated with check (created_by = auth.uid());

-- 드릴 DB: 검수 완료 드릴만 읽기 전용
create policy "skills_read" on skills for select to authenticated using (true);
create policy "drills_read_reviewed" on drills for select to authenticated using (is_reviewed);
create policy "drill_skills_read" on drill_skills for select to authenticated using (true);

-- training_sessions: 소유자만
create policy "sessions_all_own" on training_sessions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- session_drills: 소유한 훈련의 드릴만
create policy "session_drills_all_own" on session_drills for all to authenticated
  using (exists (select 1 from training_sessions s where s.id = session_id and s.user_id = auth.uid()))
  with check (exists (select 1 from training_sessions s where s.id = session_id and s.user_id = auth.uid()));

-- workout_logs: 소유자만 (소감·심리 체크 포함)
create policy "logs_all_own" on workout_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "log_drills_all_own" on log_drills for all to authenticated
  using (exists (select 1 from workout_logs l where l.id = log_id and l.user_id = auth.uid()))
  with check (exists (select 1 from workout_logs l where l.id = log_id and l.user_id = auth.uid()));

-- ai_feedbacks: 소유자만
create policy "feedbacks_select_own" on ai_feedbacks for select to authenticated using (user_id = auth.uid());
create policy "feedbacks_insert_own" on ai_feedbacks for insert to authenticated with check (user_id = auth.uid());
create policy "feedbacks_update_own" on ai_feedbacks for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- schedules: 소유자만 (팀 일정은 후속)
create policy "schedules_all_own" on schedules for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- share_requests (보조): 보낸 사람·받는 사람만 조회, 생성은 보낸 사람, 응답은 받는 사람
create policy "shares_select_party" on share_requests for select to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid());
create policy "shares_insert_sender" on share_requests for insert to authenticated with check (sender_id = auth.uid());
create policy "shares_update_receiver" on share_requests for update to authenticated using (receiver_id = auth.uid());

-- usage_logs: 조회·추가만 (삭제 불가 → 한도 우회 방지)
create policy "usage_select_own" on usage_logs for select to authenticated using (user_id = auth.uid());
create policy "usage_insert_own" on usage_logs for insert to authenticated with check (user_id = auth.uid());
