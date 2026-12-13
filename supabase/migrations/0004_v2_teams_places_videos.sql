-- 0004: LaxMate v2 — 팀 운영, 장소, 드릴 저장, 확정 드릴, 미팅 요약, 훈련 영상, 팀 로고 저장소
-- 0001~0003 위에 더하는 마이그레이션. 기존 데이터는 지우지 않음.
-- Supabase SQL Editor 또는 `supabase db push`로 실행.

-- ── enum ──────────────────────────────────────────────
create type team_affiliation as enum ('school', 'club');
create type team_role        as enum ('admin', 'member');
create type member_status    as enum ('pending', 'active');
create type dominant_hand    as enum ('right', 'left');
create type video_kind       as enum ('video', 'playlist');
create type video_visibility as enum ('team', 'private');
create type drill_source     as enum ('generated', 'picked', 'swapped');  -- AI·자동 구성 / 직접 선택 / 교체
create type rsvp_status      as enum ('going', 'maybe', 'not_going');

-- 일정 종류에 친선전 추가 (기존: training, match, etc)
alter type schedule_type add value if not exists 'friendly';

-- ── 1. 프로필: 기본 등번호, 주로 쓰는 손 ─────────────
alter table profiles
  add column default_jersey int check (default_jersey between 1 and 99),
  add column dominant_hand  dominant_hand;

-- ── 2. 장소 (0008에서 카카오 규정에 맞게 장소 ID·검색어·팀이 붙인 이름만 남김) ──
-- 주소를 직접 입력받지 않고, 카카오 로컬 API 검색 결과에서 고른 값만 저장한다.
create table places (
  id              uuid primary key default gen_random_uuid(),
  team_id         uuid references teams (id) on delete cascade,
  owner_id        uuid references profiles (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 30),
  road_address    text not null check (char_length(road_address) between 5 and 120),
  jibun_address   text check (char_length(jibun_address) <= 120),
  kakao_place_id  text check (kakao_place_id ~ '^[0-9]{1,20}$'),
  lat             double precision not null check (lat between 33 and 39),
  lng             double precision not null check (lng between 124 and 132),
  created_at      timestamptz not null default now(),
  check (team_id is not null or owner_id is not null)
);
create index on places (team_id);
create index on places (owner_id);

-- ── 3. 팀 프로필 ─────────────────────────────────────
alter table teams
  add column league             gender,
  add column affiliation        team_affiliation,
  add column description        text check (char_length(description) <= 80),
  add column region             text check (char_length(region) <= 20),
  -- team-logos 버킷 안의 경로: <team_id>/logo-<숫자>.webp
  add column logo_path          text,
  add column home_place_id      uuid references places (id) on delete set null,
  add column requires_approval  boolean not null default false,
  add column updated_at         timestamptz not null default now();

alter table teams
  add constraint teams_logo_path_format
  check (logo_path is null or logo_path ~ ('^' || id::text || '/logo-[0-9]{1,16}\.webp$'));

-- v1에서 만든 팀은 리그·소속이 비어 있어도 그대로 둔다. 새로 만들거나 고치는 팀부터 필수.
alter table teams
  add constraint teams_league_affiliation_required
  check (league is not null and affiliation is not null) not valid;

create trigger teams_updated_at before update on teams
  for each row execute function set_updated_at();

-- ── 4. 팀원 (여러 팀 소속, 팀별 등번호) ──────────────
create table team_members (
  team_id      uuid not null references teams (id) on delete cascade,
  user_id      uuid not null references profiles (id) on delete cascade,
  role         team_role not null default 'member',
  status       member_status not null default 'active',
  jersey       int check (jersey between 1 and 99),
  title        text check (char_length(title) <= 10),   -- 주장, 부주장 등
  joined_at    timestamptz not null default now(),
  approved_by  uuid references profiles (id) on delete set null,
  primary key (team_id, user_id),
  check (role = 'member' or status = 'active')
);
create index on team_members (user_id);
-- 같은 팀 안에서 활동 중인 팀원끼리는 등번호가 겹치지 않음
create unique index team_members_jersey_unique
  on team_members (team_id, jersey) where status = 'active' and jersey is not null;

-- v1의 profiles.team_id를 팀원 행으로 옮김 (팀을 만든 사람은 운영진)
insert into team_members (team_id, user_id, role, status)
select p.team_id, p.id,
       case when t.created_by = p.id then 'admin'::team_role else 'member'::team_role end,
       'active'
from profiles p join teams t on t.id = p.team_id
on conflict do nothing;
comment on column profiles.team_id is 'v1 호환용. v2는 team_members를 사용';

-- RLS 안에서 쓰는 권한 확인 함수 (정책끼리 서로 부르며 무한 반복되지 않도록 security definer)
create or replace function is_team_member(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members
                 where team_id = p_team and user_id = auth.uid() and status = 'active');
$$;

create or replace function is_team_admin(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members
                 where team_id = p_team and user_id = auth.uid() and status = 'active' and role = 'admin');
$$;

create or replace function shares_team(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members a join team_members b on a.team_id = b.team_id
                 where a.user_id = auth.uid() and a.status = 'active'
                   and b.user_id = p_user and b.status = 'active');
$$;

-- 마지막 운영진은 다른 운영진을 지정하기 전에 나가거나 강등될 수 없음.
-- 팀 자체를 지울 때(연쇄 삭제)는 팀 행이 이미 없으므로 막지 않는다.
create or replace function guard_last_admin() returns trigger
language plpgsql as $$
begin
  if old.role = 'admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.status <> 'active')
     and exists (select 1 from teams where id = old.team_id)
     and not exists (select 1 from team_members
                     where team_id = old.team_id and user_id <> old.user_id
                       and role = 'admin' and status = 'active') then
    raise exception 'last_admin: 다른 팀원을 운영진으로 지정한 뒤에 나갈 수 있어요'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;

create trigger team_members_last_admin
  before update or delete on team_members
  for each row execute function guard_last_admin();

-- ── 5. 팀 초대 ───────────────────────────────────────
create table team_invites (
  id                 uuid primary key default gen_random_uuid(),
  team_id            uuid not null references teams (id) on delete cascade,
  -- 헷갈리는 글자(0, O, 1, I, L) 제외한 31종
  code               text not null unique check (code ~ '^LAX-[A-HJKMNP-Z2-9]{4}$'),
  token              text not null unique check (token ~ '^[A-Za-z0-9_-]{22}$'),
  expires_at         timestamptz not null default now() + interval '7 days',
  max_uses           int not null default 30 check (max_uses between 1 and 100),
  used_count         int not null default 0 check (used_count between 0 and max_uses),
  requires_approval  boolean not null default false,
  created_by         uuid references profiles (id) on delete set null,
  revoked_at         timestamptz,
  created_at         timestamptz not null default now()
);
create index on team_invites (team_id, created_at desc);

-- 코드 입력 시도 기록: 10분에 5회까지
create table invite_attempts (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references profiles (id) on delete cascade,
  attempted_at  timestamptz not null default now(),
  succeeded     boolean not null
);
create index on invite_attempts (user_id, attempted_at desc);

create or replace function new_invite_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- 31자
  bytes bytea := gen_random_bytes(4);
  out text := 'LAX-';
begin
  for i in 0..3 loop
    out := out || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
  end loop;
  return out;
end $$;

create or replace function new_invite_token() returns text
language sql volatile as $$
  select translate(rtrim(encode(gen_random_bytes(16), 'base64'), '='), '+/', '-_');
$$;

-- 새 초대 코드 발급. 이전 코드는 모두 만료 처리 (운영진만)
create or replace function issue_team_invite(p_team uuid) returns team_invites
language plpgsql security definer set search_path = public as $$
declare
  inv team_invites;
begin
  if not is_team_admin(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update team_invites set revoked_at = now() where team_id = p_team and revoked_at is null;
  loop
    begin
      insert into team_invites (team_id, code, token, requires_approval, created_by)
      select p_team, new_invite_code(), new_invite_token(), t.requires_approval, auth.uid()
      from teams t where t.id = p_team
      returning * into inv;
      return inv;
    exception when unique_violation then
      -- 코드가 겹치면 다시 뽑음
    end;
  end loop;
end $$;

-- 팀 만들기: 팀, 만든 사람의 운영진 자격, 첫 초대 코드를 한 번에
create or replace function create_team(
  p_name text, p_league gender, p_affiliation team_affiliation,
  p_description text default null, p_region text default null,
  p_requires_approval boolean default false, p_jersey int default null
) returns teams
language plpgsql security definer set search_path = public as $$
declare
  t teams;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into teams (name, league, affiliation, description, region, requires_approval, created_by)
  values (btrim(p_name), p_league, p_affiliation, nullif(btrim(p_description), ''),
          nullif(btrim(p_region), ''), p_requires_approval, auth.uid())
  returning * into t;
  insert into team_members (team_id, user_id, role, status, jersey)
  values (t.id, auth.uid(), 'admin', 'active',
          coalesce(p_jersey, (select default_jersey from profiles where id = auth.uid())));
  perform issue_team_invite(t.id);
  return t;
end $$;

-- 초대 코드(또는 링크 토큰)로 참여. 승인이 필요한 팀이면 대기 상태로 들어감.
-- 코드가 틀리거나 만료됐으면 null을 돌려줌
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
          case when inv.requires_approval then 'pending'::member_status else 'active'::member_status end,
          coalesce(p_jersey, (select default_jersey from profiles where id = auth.uid())))
  on conflict (team_id, user_id) do nothing
  returning * into m;
  if m.team_id is null then
    raise exception 'already_member' using errcode = 'P0001';
  end if;

  update team_invites set used_count = used_count + 1 where id = inv.id;
  insert into invite_attempts (user_id, succeeded) values (auth.uid(), true);
  return m;
end $$;

-- 초대 미리보기: 아직 팀원이 아니어도 코드·링크로 팀 정보와 초대한 사람을 볼 수 있게 한다.
-- 시도 횟수 제한은 join_team과 같은 기록을 쓴다. 코드가 틀리면 빈 결과.
create or replace function preview_invite(p_code_or_token text)
returns table (
  team_id uuid, team_name text, league gender, affiliation team_affiliation, region text,
  description text, logo_path text, member_count int, requires_approval boolean,
  expires_at timestamptz, inviter_name text, inviter_jersey int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if (select count(*) from invite_attempts
       where user_id = auth.uid() and not succeeded and attempted_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too_many_attempts: 10분 뒤에 다시 시도해 주세요' using errcode = 'P0001';
  end if;
  return query
  select t.id, t.name, t.league, t.affiliation, t.region, t.description, t.logo_path,
         (select count(*)::int from team_members m where m.team_id = t.id and m.status = 'active'),
         i.requires_approval, i.expires_at,
         p.name, im.jersey
  from team_invites i
  join teams t on t.id = i.team_id
  left join profiles p on p.id = i.created_by
  left join team_members im on im.team_id = i.team_id and im.user_id = i.created_by and im.status = 'active'
  where (i.code = upper(btrim(p_code_or_token)) or i.token = btrim(p_code_or_token))
    and i.revoked_at is null and i.expires_at > now() and i.used_count < i.max_uses;
end $$;

-- 팀 삭제: 운영진만, 팀 이름을 정확히 입력해야 함
create or replace function delete_team(p_team uuid, p_confirm_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_team_admin(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from teams where id = p_team and name = btrim(p_confirm_name)) then
    raise exception 'name_mismatch: 팀 이름이 일치하지 않아요' using errcode = 'P0001';
  end if;
  delete from teams where id = p_team;
end $$;

-- ── 6. 일정·훈련: 팀 일정, 장소, 확정(자물쇠) 드릴 ───
alter table schedules
  add column place_id      uuid references places (id) on delete set null,
  add column rsvp_deadline timestamptz;

-- 팀 일정 참석 응답
create table schedule_rsvps (
  schedule_id   uuid not null references schedules (id) on delete cascade,
  user_id       uuid not null references profiles (id) on delete cascade,
  status        rsvp_status not null,
  responded_at  timestamptz not null default now(),
  primary key (schedule_id, user_id)
);
create index on schedules (team_id, start_at);

alter table training_sessions
  add column team_id uuid references teams (id) on delete set null;
create index on training_sessions (team_id, updated_at desc);

alter table session_drills
  add column is_locked boolean not null default false,
  add column source    drill_source not null default 'generated';

-- ── 7. 드릴 저장 (책갈피) ────────────────────────────
create table saved_drills (
  user_id     uuid not null references profiles (id) on delete cascade,
  drill_id    uuid not null references drills (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, drill_id)
);

-- ── 8. 팀 미팅 요약 (F-20) ───────────────────────────
-- 원본 음성은 저장하지 않는다. 요약과 정한 것만 남김.
create table team_meeting_notes (
  id           uuid primary key default gen_random_uuid(),
  team_id      uuid not null references teams (id) on delete cascade,
  schedule_id  uuid references schedules (id) on delete set null,
  created_by   uuid references profiles (id) on delete set null,
  held_at      timestamptz not null,
  summary      text not null check (char_length(summary) <= 2000),
  -- [{"text": "...", "owner_id": "<uuid|null>"}]
  decisions    jsonb not null default '[]' check (jsonb_typeof(decisions) = 'array'),
  consented    int not null check (consented >= 1),
  created_at   timestamptz not null default now()
);
create index on team_meeting_notes (team_id, held_at desc);

-- ── 9. 훈련 영상 (유튜브 링크, 선택 기능) ────────────
-- 영상 파일은 받지 않고 유튜브 ID만 저장한다. 미등록(일부 공개) 영상과 재생목록을 쓴다.
-- 비공개 영상은 다른 사람이 재생할 수 없으므로 앱이 추가 단계에서 막는다(oEmbed 확인).
create table training_videos (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references profiles (id) on delete cascade,
  team_id        uuid references teams (id) on delete cascade,
  kind           video_kind not null,
  youtube_id     text not null,
  title          text not null check (char_length(title) between 1 and 80),
  thumbnail_url  text check (thumbnail_url ~ '^https://i[0-9]?\.ytimg\.com/'),
  start_seconds  int check (start_seconds >= 0),
  item_count     int check (item_count >= 0),               -- 재생목록 영상 수(알 때만)
  recorded_on    date not null,
  schedule_id    uuid references schedules (id) on delete set null,
  log_id         uuid references workout_logs (id) on delete set null,
  visibility     video_visibility not null default 'team',
  memo           text check (char_length(memo) <= 200),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((kind = 'video'    and youtube_id ~ '^[A-Za-z0-9_-]{11}$')
      or (kind = 'playlist' and youtube_id ~ '^[A-Za-z0-9_-]{13,64}$')),
  check (kind = 'video' or start_seconds is null),
  check (visibility = 'private' or team_id is not null),
  unique (owner_id, kind, youtube_id)
);
create index on training_videos (team_id, recorded_on desc);
create index on training_videos (owner_id, recorded_on desc);
create index on training_videos (schedule_id);
create trigger training_videos_updated_at before update on training_videos
  for each row execute function set_updated_at();

-- ── 10. RLS ──────────────────────────────────────────
alter table places              enable row level security;
alter table team_members        enable row level security;
alter table team_invites        enable row level security;
alter table invite_attempts     enable row level security;
alter table saved_drills        enable row level security;
alter table team_meeting_notes  enable row level security;
alter table schedule_rsvps      enable row level security;
alter table training_videos     enable row level security;

-- profiles: 같은 팀 팀원의 이름·등번호는 볼 수 있음
create policy "profiles_select_teammates" on profiles for select to authenticated
  using (shares_team(id));

-- teams: 운영진만 수정. 생성·삭제는 create_team / delete_team 함수로만
-- (v1의 직접 생성 정책은 운영진 없는 팀이 생길 수 있어 없앰)
drop policy if exists "teams_insert_self" on teams;
create policy "teams_update_admin" on teams for update to authenticated
  using (is_team_admin(id)) with check (is_team_admin(id));

-- team_members: 같은 팀 활동 팀원은 서로 보임, 본인 행(대기 포함)도 보임
create policy "members_select" on team_members for select to authenticated
  using (user_id = auth.uid() or is_team_member(team_id));
-- 운영진: 승인, 역할·등번호·직함 변경, 내보내기
create policy "members_update_admin" on team_members for update to authenticated
  using (is_team_admin(team_id)) with check (is_team_admin(team_id));
-- 본인: 내 등번호 변경 (역할·상태는 바꿀 수 없음 → 아래 트리거)
create policy "members_update_self" on team_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "members_delete" on team_members for delete to authenticated
  using (user_id = auth.uid() or is_team_admin(team_id));

create or replace function guard_member_self_update() returns trigger
language plpgsql as $$
begin
  if new.team_id <> old.team_id or new.user_id <> old.user_id then
    raise exception 'forbidden: 팀과 사람은 바꿀 수 없어요' using errcode = '42501';
  end if;
  if new.user_id = auth.uid() and not is_team_admin(new.team_id)
     and (new.role <> old.role or new.status <> old.status or new.title is distinct from old.title) then
    raise exception 'forbidden: 역할과 상태는 운영진만 바꿀 수 있어요' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger team_members_self_update
  before update on team_members
  for each row execute function guard_member_self_update();

-- team_invites: 운영진만 보고 회수. 발급은 issue_team_invite
create policy "invites_select_admin" on team_invites for select to authenticated
  using (is_team_admin(team_id));
create policy "invites_update_admin" on team_invites for update to authenticated
  using (is_team_admin(team_id)) with check (is_team_admin(team_id));

-- invite_attempts: 함수 안에서만 씀 (정책 없음 = 직접 접근 불가)

-- places: 팀 장소는 팀원이 보고 운영진이 관리, 개인 장소는 본인만
create policy "places_select" on places for select to authenticated
  using (owner_id = auth.uid() or (team_id is not null and is_team_member(team_id)));
create policy "places_write" on places for all to authenticated
  using ((team_id is null and owner_id = auth.uid()) or (team_id is not null and is_team_admin(team_id)))
  with check ((team_id is null and owner_id = auth.uid()) or (team_id is not null and is_team_admin(team_id)));

-- schedules: 팀 일정은 팀원이 보고 운영진이 관리 (기존 본인 정책은 그대로)
create policy "schedules_select_team" on schedules for select to authenticated
  using (team_id is not null and is_team_member(team_id));
create policy "schedules_write_team_admin" on schedules for all to authenticated
  using (team_id is not null and is_team_admin(team_id))
  with check (team_id is not null and is_team_admin(team_id));

-- schedule_rsvps: 그 팀 팀원은 응답 현황을 보고, 본인 응답만 쓰고 바꿈(마감 전까지)
create policy "rsvps_select_team" on schedule_rsvps for select to authenticated
  using (exists (select 1 from schedules s where s.id = schedule_id and s.team_id is not null and is_team_member(s.team_id)));
create policy "rsvps_write_self" on schedule_rsvps for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
              and exists (select 1 from schedules s where s.id = schedule_id and s.team_id is not null
                            and is_team_member(s.team_id)
                            and (s.rsvp_deadline is null or s.rsvp_deadline > now())));

-- training_sessions: 저장한 팀 훈련은 팀원이 볼 수 있음
create policy "sessions_select_team" on training_sessions for select to authenticated
  using (team_id is not null and status = 'saved' and is_team_member(team_id));
create policy "session_drills_select_team" on session_drills for select to authenticated
  using (exists (select 1 from training_sessions s
                 where s.id = session_id and s.team_id is not null
                   and s.status = 'saved' and is_team_member(s.team_id)));

-- saved_drills: 본인만
create policy "saved_drills_all_own" on saved_drills for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- team_meeting_notes: 팀원은 읽기, 운영진은 작성·수정·삭제
create policy "meeting_notes_select" on team_meeting_notes for select to authenticated
  using (is_team_member(team_id));
create policy "meeting_notes_write_admin" on team_meeting_notes for all to authenticated
  using (is_team_admin(team_id)) with check (is_team_admin(team_id));

-- training_videos: 올린 사람은 전부, 팀 공개 영상은 팀원이 봄.
-- 팀 영상은 팀원이 올리고, 올린 사람이나 운영진이 고치거나 지움
create policy "videos_select" on training_videos for select to authenticated
  using (owner_id = auth.uid() or (visibility = 'team' and is_team_member(team_id)));
create policy "videos_insert" on training_videos for insert to authenticated
  with check (owner_id = auth.uid() and (team_id is null or is_team_member(team_id)));
create policy "videos_update" on training_videos for update to authenticated
  using (owner_id = auth.uid() or (team_id is not null and is_team_admin(team_id)))
  with check (team_id is null or is_team_member(team_id) or is_team_admin(team_id));
create policy "videos_delete" on training_videos for delete to authenticated
  using (owner_id = auth.uid() or (team_id is not null and is_team_admin(team_id)));

-- 팀원 명단: 화면에 "본명 #등번호"를 그릴 때 쓰는 뷰. 이름은 어디에도 복사해 두지 않고 매번 여기서 만든다.
-- security_invoker라 보는 사람의 RLS가 그대로 적용됨(같은 팀 활동 팀원만 보임).
create view team_roster with (security_invoker = true) as
select m.team_id, m.user_id, p.name, m.jersey, m.role, m.status, m.title,
       p.player_role, p.dominant_hand, p.experience, m.joined_at,
       p.name || coalesce(' #' || m.jersey::text, '') as display_name
from team_members m join profiles p on p.id = m.user_id;
grant select on team_roster to authenticated;

-- 함수 실행 권한: 로그인한 사용자만
revoke execute on function create_team(text, gender, team_affiliation, text, text, boolean, int) from public;
revoke execute on function join_team(text, int) from public;
revoke execute on function issue_team_invite(uuid) from public;
revoke execute on function delete_team(uuid, text) from public;
revoke execute on function preview_invite(text) from public;
grant execute on function create_team(text, gender, team_affiliation, text, text, boolean, int) to authenticated;
grant execute on function join_team(text, int) to authenticated;
grant execute on function issue_team_invite(uuid) to authenticated;
grant execute on function delete_team(uuid, text) to authenticated;
grant execute on function preview_invite(text) to authenticated;

-- ── 11. 팀 로고 저장소 ───────────────────────────────
-- 받는 형식: PNG·JPG·WebP, 2MB 이하. 앱이 올리기 전에 정사각형으로 자르고 512×512 WebP로 바꿔서 올린다.
-- SVG·GIF·HEIC는 받지 않음 (SVG는 스크립트를 품을 수 있고, HEIC는 브라우저 대부분이 못 읽음).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-logos', 'team-logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 경로 첫 폴더가 팀 id. 그 팀 운영진만 올리고 바꾸고 지움. 읽기는 공개 버킷이라 누구나.
create policy "team_logos_insert_admin" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-logos'
              and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
              and is_team_admin(((storage.foldername(name))[1])::uuid));
create policy "team_logos_update_admin" on storage.objects for update to authenticated
  using (bucket_id = 'team-logos'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and is_team_admin(((storage.foldername(name))[1])::uuid));
create policy "team_logos_delete_admin" on storage.objects for delete to authenticated
  using (bucket_id = 'team-logos'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and is_team_admin(((storage.foldername(name))[1])::uuid));
