-- LaxMate MVP 스키마 (ERD 기준)
-- Supabase SQL Editor에서 0001 → 0002 → seed.sql 순서로 실행

create extension if not exists pgcrypto;

-- ── enum ──────────────────────────────────────────────
create type gender            as enum ('men', 'women');
create type experience_level  as enum ('beginner', 'intermediate', 'advanced');
create type player_role       as enum ('field', 'goalie');
create type field_position    as enum ('attack', 'midfield', 'defense');
create type plan_type         as enum ('free', 'premium');
create type contact_level     as enum ('none', 'limited', 'full');
create type lax_format        as enum ('sixes', 'field');
create type gender_scope      as enum ('common', 'men', 'women');
create type gender_mode       as enum ('men', 'women', 'mixed');
create type session_type      as enum ('individual', 'team');
create type generated_by      as enum ('rule', 'rule_llm');
create type session_status    as enum ('draft', 'saved');
create type drill_phase       as enum ('warmup', 'main', 'cooldown');
create type schedule_type     as enum ('training', 'match', 'etc');
create type share_status      as enum ('pending', 'accepted', 'rejected');
create type usage_kind        as enum ('generate', 'regenerate', 'feedback');

-- updated_at 자동 갱신
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ── 1. 계정·팀 ────────────────────────────────────────
create table teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 1 and 40),
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create table profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  name          text not null check (name ~ '^[가-힣]{2,10}$'),
  gender        gender not null,
  team_id       uuid references teams (id) on delete set null,
  experience    experience_level not null,
  player_role   player_role not null,
  position      field_position,          -- 후속(필드 확장)
  is_long_pole  boolean,                 -- 후속(필드 확장)
  plan          plan_type not null default 'free',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger profiles_updated_at before update on profiles
  for each row execute function set_updated_at();

alter table teams
  add constraint teams_created_by_fkey
  foreign key (created_by) references profiles (id) on delete set null;

-- ── 2. 드릴 ───────────────────────────────────────────
create table skills (
  id    int primary key,
  name  text not null unique
);

create table drills (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  purpose          text not null,
  steps            jsonb not null check (jsonb_typeof(steps) = 'array'),
  cautions         text,
  min_players      int not null check (min_players >= 1),
  max_players      int not null check (max_players >= min_players),
  default_minutes  int not null check (default_minutes >= 2),
  difficulty       experience_level not null,
  contact_level    contact_level not null,
  requires_goalie  boolean not null default false,
  goals_required   int not null default 0 check (goals_required >= 0),
  balls_required   int not null default 1 check (balls_required >= 0),
  -- ERD 추가 컬럼: 공간 조건 필터(F-04-2)용. small=벽·소공간, half=하프 코트, full=풀 코트
  space_required   text not null default 'small' check (space_required in ('small', 'half', 'full')),
  format           lax_format not null default 'sixes',
  gender_scope     gender_scope not null default 'common',
  field_compatible boolean not null default false,
  is_reviewed      boolean not null default false,
  created_at       timestamptz not null default now()
);

create table drill_skills (
  drill_id  uuid references drills (id) on delete cascade,
  skill_id  int references skills (id) on delete cascade,
  primary key (drill_id, skill_id)
);

-- ── 3. 훈련·기록·피드백 ───────────────────────────────
create table training_sessions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references profiles (id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 60),
  gender_mode        gender_mode not null,
  session_type       session_type not null,
  player_count       int not null check (player_count between 1 and 30),
  total_minutes      int not null check (total_minutes between 15 and 180),
  goals_available    int not null default 0 check (goals_available >= 0),
  balls_available    int not null check (balls_available >= 0),
  space              text check (space in ('small', 'half', 'full')),
  -- ERD 추가 컬럼: 골리 참여 여부(골리 필수 드릴 필터, 부분 재생성 시 조건 재사용)
  has_goalie         boolean not null default false,
  target_skill_id    int references skills (id),
  format             lax_format not null default 'sixes',
  generated_by       generated_by not null,
  status             session_status not null default 'draft',
  source_session_id  uuid references training_sessions (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (session_type = 'team' or player_count = 1)
);
create index on training_sessions (user_id, updated_at desc);
create trigger training_sessions_updated_at before update on training_sessions
  for each row execute function set_updated_at();

create table session_drills (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references training_sessions (id) on delete cascade,
  drill_id        uuid not null references drills (id),
  phase           drill_phase not null,
  order_index     int not null,
  minutes         int not null check (minutes >= 2),
  coaching_point  text
);
create index on session_drills (session_id, phase, order_index);

-- 기록이 있는 훈련은 삭제 불가(restrict). 앱에서는 수정 시 복사본을 만듦
create table workout_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles (id) on delete cascade,
  session_id    uuid not null references training_sessions (id) on delete restrict,
  started_at    timestamptz not null,
  ended_at      timestamptz,
  is_completed  boolean not null default false,
  rpe           int check (rpe between 1 and 10),
  reflection    text check (char_length(reflection) <= 1000),
  confidence    int check (confidence between 1 and 5),
  focus         int check (focus between 1 and 5),
  tension       int check (tension between 1 and 5),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on workout_logs (user_id, started_at desc);
create trigger workout_logs_updated_at before update on workout_logs
  for each row execute function set_updated_at();

create table log_drills (
  log_id            uuid references workout_logs (id) on delete cascade,
  session_drill_id  uuid references session_drills (id) on delete cascade,
  completed         boolean not null,
  primary key (log_id, session_drill_id)
);

create table ai_feedbacks (
  id          uuid primary key default gen_random_uuid(),
  log_id      uuid not null references workout_logs (id) on delete cascade,
  user_id     uuid not null references profiles (id) on delete cascade,
  technical   jsonb not null,
  mental      jsonb,
  model       text not null,
  is_helpful  boolean,
  created_at  timestamptz not null default now()
);
create index on ai_feedbacks (user_id, created_at desc);

-- ── 4. 일정·공유·사용량 ───────────────────────────────
create table schedules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles (id) on delete cascade,
  team_id     uuid references teams (id) on delete cascade,   -- 후속(팀 일정)
  type        schedule_type not null,
  title       text not null check (char_length(title) between 1 and 60),
  start_at    timestamptz not null,
  end_at      timestamptz,
  location    text,
  memo        text,
  session_id  uuid references training_sessions (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (end_at is null or end_at >= start_at)
);
create index on schedules (user_id, start_at);
create trigger schedules_updated_at before update on schedules
  for each row execute function set_updated_at();

create table share_requests (
  id                 uuid primary key default gen_random_uuid(),
  session_id         uuid not null references training_sessions (id) on delete cascade,
  sender_id          uuid not null references profiles (id) on delete cascade,
  receiver_id        uuid not null references profiles (id) on delete cascade,
  status             share_status not null default 'pending',
  copied_session_id  uuid references training_sessions (id) on delete set null,
  created_at         timestamptz not null default now(),
  responded_at       timestamptz,
  unique (session_id, receiver_id)
);

create table usage_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles (id) on delete cascade,
  kind        usage_kind not null,
  created_at  timestamptz not null default now()
);
create index on usage_logs (user_id, kind, created_at);
