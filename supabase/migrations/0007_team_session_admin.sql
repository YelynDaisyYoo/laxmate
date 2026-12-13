-- 0007: 팀 훈련은 만든 사람뿐 아니라 그 팀 운영진도 고칠 수 있게 함 (기획서 메뉴 표: "만든 사람, 팀 훈련은 운영진")
-- 개인 훈련은 지금처럼 만든 사람만.

create policy "sessions_write_team_admin" on training_sessions for all to authenticated
  using (team_id is not null and is_team_admin(team_id))
  with check (team_id is not null and is_team_admin(team_id));

create policy "session_drills_write_team_admin" on session_drills for all to authenticated
  using (exists (select 1 from training_sessions s
                 where s.id = session_id and s.team_id is not null and is_team_admin(s.team_id)))
  with check (exists (select 1 from training_sessions s
                      where s.id = session_id and s.team_id is not null and is_team_admin(s.team_id)));

-- 팀 훈련을 팀원이 아닌 사람이 만들지 못하게: 팀을 지정하려면 그 팀 팀원이어야 함
create or replace function guard_session_team() returns trigger
language plpgsql as $$
begin
  -- 앱 사용자(authenticated)만 검사. 대시보드·마이그레이션 같은 관리자 작업은 막지 않음
  if current_user = 'authenticated' and new.team_id is not null and not is_team_member(new.team_id) then
    raise exception 'forbidden: 팀원만 팀 훈련을 만들 수 있어요' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger training_sessions_team_guard
  before insert or update of team_id on training_sessions
  for each row execute function guard_session_team();

-- 일정: v1의 "본인 일정" 정책만으로는 남의 팀 일정을 만들 수 있어서, 팀 일정은 그 팀 운영진만 만들고 옮길 수 있게 함
create or replace function guard_schedule_team() returns trigger
language plpgsql as $$
begin
  if current_user = 'authenticated' and new.team_id is not null and not is_team_admin(new.team_id) then
    raise exception 'forbidden: 팀 일정은 운영진만 만들 수 있어요' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger schedules_team_guard
  before insert or update of team_id on schedules
  for each row execute function guard_schedule_team();
