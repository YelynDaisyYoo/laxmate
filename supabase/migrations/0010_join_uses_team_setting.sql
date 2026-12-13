-- 0010: 초대 코드로 참여할 때 승인 여부를 '지금 팀 설정'으로 정한다.
--
-- 0004의 join_team은 코드를 발급할 때 복사해 둔 team_invites.requires_approval을 봤다.
-- 그래서 운영진이 '가입 승인 후 참여'를 켜도 이미 나간 코드로는 승인 없이 들어올 수 있었다.
-- 이제 teams.requires_approval을 본다. 이미 팀원인 경우의 오류 문구도 한국어로 바꾼다.
-- 몇 번 실행해도 결과가 같다(create or replace).

create or replace function join_team(p_code_or_token text, p_jersey int default null)
returns team_members
language plpgsql security definer set search_path = public as $$
declare
  inv team_invites;
  m team_members;
  recent int;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select count(*) into recent from invite_attempts
   where user_id = auth.uid() and not succeeded and attempted_at > now() - interval '10 minutes';
  if recent >= 5 then
    raise exception 'too_many_attempts: 10분 뒤에 다시 시도해 주세요' using errcode = 'P0001';
  end if;

  select * into inv from team_invites
   where (code = upper(btrim(p_code_or_token)) or token = btrim(p_code_or_token))
     and revoked_at is null and expires_at > now() and used_count < max_uses
   for update;
  if not found then
    -- 오류를 던지면 시도 기록까지 되돌려지므로, 기록을 남기고 빈 값을 돌려준다(API가 "코드를 다시 확인해 주세요"로 안내)
    insert into invite_attempts (user_id, succeeded) values (auth.uid(), false);
    return null;
  end if;

  insert into team_members (team_id, user_id, role, status, jersey)
  values (inv.team_id, auth.uid(), 'member',
          case when (select requires_approval from teams where id = inv.team_id)
               then 'pending'::member_status else 'active'::member_status end,
          coalesce(p_jersey, (select default_jersey from profiles where id = auth.uid())))
  on conflict (team_id, user_id) do nothing
  returning * into m;
  if m.team_id is null then
    raise exception 'already_member: 이미 이 팀에 참여했어요' using errcode = 'P0001';
  end if;

  update team_invites set used_count = used_count + 1 where id = inv.id;
  insert into invite_attempts (user_id, succeeded) values (auth.uid(), true);
  return m;
end $$;
