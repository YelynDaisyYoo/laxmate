-- 운영진 팀 리포트(PC "팀 리포트")와 서비스 관리자 드릴 검수(PC "드릴 검수").
-- 둘 다 security definer 함수로만 읽고 고친다. 함수가 권한을 먼저 확인한다.

-- ── 1. 서비스 관리자 ─────────────────────────────────────
-- 행은 SQL Editor에서 직접 넣는다(앱에는 관리자를 만드는 화면이 없다).
create table app_admins (
  user_id     uuid primary key references profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table app_admins enable row level security;
create policy "app_admins_read_self" on app_admins for select to authenticated using (user_id = auth.uid());
grant select on app_admins to authenticated;

create or replace function is_app_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_admins where user_id = auth.uid());
$$;
revoke execute on function is_app_admin() from public;
grant execute on function is_app_admin() to authenticated;

-- 관리자는 검수 전 드릴(초안·검수 중)도 본다. 일반 사용자는 그대로 승인된 드릴만.
create policy "drills_read_admin" on drills for select to authenticated using (is_app_admin());

-- 검수 이력: 누가 언제 어떤 상태로 바꿨는지, 수정 요청 메모
create table drill_reviews (
  id          uuid primary key default gen_random_uuid(),
  drill_id    uuid not null references drills (id) on delete cascade,
  reviewer_id uuid references profiles (id) on delete set null,
  status      review_state not null,
  note        text check (char_length(note) <= 300),
  created_at  timestamptz not null default now()
);
create index on drill_reviews (drill_id, created_at desc);
alter table drill_reviews enable row level security;
create policy "drill_reviews_admin" on drill_reviews for select to authenticated using (is_app_admin());
grant select on drill_reviews to authenticated;

-- 검수: 상태를 바꾸고(승인 → 훈련 생성에 쓰임, 그 밖 → 빠짐) 인원·난이도·코칭 포인트를 고칠 수 있다.
create or replace function review_drill(
  p_drill uuid,
  p_status review_state,
  p_note text default null,
  p_min_players int default null,
  p_max_players int default null,
  p_level int default null,
  p_coaching_points jsonb default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_app_admin() then
    raise exception 'forbidden: 관리자만 드릴을 검수할 수 있어요' using errcode = '42501';
  end if;
  if p_coaching_points is not null and jsonb_typeof(p_coaching_points) <> 'array' then
    raise exception 'bad_input: 코칭 포인트 형식이 올바르지 않아요' using errcode = '22023';
  end if;
  update drills
     set review_status   = p_status,
         reviewed_by     = auth.uid(),
         reviewed_at     = case when p_status = 'approved' then now() else reviewed_at end,
         min_players     = coalesce(p_min_players, min_players),
         max_players     = coalesce(p_max_players, max_players),
         level           = coalesce(p_level, level),
         coaching_points = coalesce(p_coaching_points, coaching_points)
   where id = p_drill;
  if not found then
    raise exception 'not_found: 드릴을 찾을 수 없어요' using errcode = 'P0002';
  end if;
  insert into drill_reviews (drill_id, reviewer_id, status, note)
  values (p_drill, auth.uid(), p_status, nullif(btrim(p_note), ''));
end $$;
revoke execute on function review_drill(uuid, review_state, text, int, int, int, jsonb) from public;
grant execute on function review_drill(uuid, review_state, text, int, int, int, jsonb) to authenticated;

-- ── 2. 팀 리포트(운영진) ─────────────────────────────────
-- 최근 p_weeks주와 그 전 p_weeks주를 비교한다. 팀원 개인 기록은 보여 주지 않고,
-- 멘탈 점수는 3명 이상이 남겼을 때만 평균으로 낸다.
create or replace function team_report(p_team uuid, p_weeks int default 4) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_from     timestamptz := now() - make_interval(weeks => p_weeks);
  v_prev     timestamptz := now() - make_interval(weeks => 2 * p_weeks);
  v_members  int;
  v_out      jsonb;
begin
  if not is_team_admin(p_team) then
    raise exception 'forbidden: 운영진만 팀 리포트를 볼 수 있어요' using errcode = '42501';
  end if;
  if p_weeks not between 1 and 12 then
    raise exception 'bad_input: 기간은 1~12주로 골라 주세요' using errcode = '22023';
  end if;
  select count(*) into v_members from team_members where team_id = p_team and status = 'active';

  with past as (
    select s.id, s.type, s.session_id
      from schedules s
     where s.team_id = p_team and s.start_at >= v_from and s.start_at < now()
  ), trainings as (
    select p.id, (select count(*) from schedule_rsvps r where r.schedule_id = p.id and r.status = 'going') as going
      from past p where p.type = 'training'
  ), answered as (
    select count(*) as n
      from schedule_rsvps r join past p on p.id = r.schedule_id
      join team_members m on m.team_id = p_team and m.user_id = r.user_id and m.status = 'active'
  ), mood as (
    select avg((l.focus + l.confidence) / 2.0) as score, count(distinct l.user_id) as people
      from workout_logs l
     where l.team_id = p_team and l.started_at >= v_from and l.focus is not null and l.confidence is not null
  ), areas as (
    select d.area::text as area, sum(sd.minutes)::int as minutes
      from past p
      join session_drills sd on sd.session_id = p.session_id
      join drills d on d.id = sd.drill_id
     where p.type = 'training' and d.area is not null
     group by d.area
  ), upcoming as (
    select s.id, s.title, s.type::text as type, s.start_at,
           count(r.*) filter (where r.status = 'going')     as going,
           count(r.*) filter (where r.status = 'not_going') as not_going,
           count(r.*) filter (where m.user_id is not null)  as responded
      from schedules s
      left join schedule_rsvps r on r.schedule_id = s.id
      left join team_members m on m.team_id = p_team and m.user_id = r.user_id and m.status = 'active'
     where s.team_id = p_team and s.start_at >= now()
     group by s.id
     order by s.start_at
     limit 4
  )
  select jsonb_build_object(
    'weeks',           p_weeks,
    'members',         v_members,
    'trainings',       (select count(*) from trainings),
    'trainings_prev',  (select count(*) from schedules s
                         where s.team_id = p_team and s.type = 'training'
                           and s.start_at >= v_prev and s.start_at < v_from),
    'attendance_avg',  (select round(avg(going)::numeric, 1) from trainings),
    'schedules',       (select count(*) from past),
    'answered',        (select n from answered),
    'mood',            (select case when people >= 3 then round(score::numeric, 1) end from mood),
    'mood_people',     (select people from mood),
    'areas',           coalesce((select jsonb_agg(jsonb_build_object('area', area, 'minutes', minutes)
                                                  order by minutes desc) from areas), '[]'::jsonb),
    'upcoming',        coalesce((select jsonb_agg(jsonb_build_object(
                                   'id', id, 'title', title, 'type', type, 'start_at', start_at,
                                   'going', going, 'not_going', not_going,
                                   'unanswered', greatest(v_members - responded, 0)) order by start_at)
                                 from upcoming), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;
revoke execute on function team_report(uuid, int) from public;
grant execute on function team_report(uuid, int) to authenticated;
