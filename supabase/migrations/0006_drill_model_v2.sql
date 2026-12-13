-- 0006: 드릴 구조 v2 — 영역 10개, 기본 드릴 + 변형, 난이도 1~5, 손, 장비, 내용 항목, 애니메이션, 검수 3단계, 근거 주제·출처
-- 기존 drills 행과 id는 그대로 두고 열을 더한다. 엔진이 읽는 열(difficulty, is_reviewed 등)은 유지.

create type drill_area as enum (
  'fundamentals',     -- 기본기
  'offense',          -- 공격
  'defense',          -- 수비
  'agility',          -- 어질리티·컨디셔닝
  'clear',            -- 클리어
  'ride',             -- 라이드
  'goalie',           -- 골리
  'game',             -- 게임형
  'warmup_recovery',  -- 워밍업·회복
  'draw_faceoff'      -- 드로우·페이스오프
);
create type drill_stage  as enum ('easy', 'standard', 'hard');
create type drill_hand   as enum ('right', 'left');
create type review_state as enum ('draft', 'in_review', 'approved');
create type drill_link_kind as enum ('easier', 'harder', 'pairs_with');

alter table drills
  add column slug            text unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column area            drill_area,
  add column level           smallint check (level between 1 and 5),
  add column stage           drill_stage not null default 'standard',
  add column hand            drill_hand,
  add column base_drill_id   uuid references drills (id) on delete cascade,
  add column equipment       text[] not null default '{}',
  add column setup           text,
  add column coaching_points jsonb not null default '[]' check (jsonb_typeof(coaching_points) = 'array'),
  add column common_mistakes jsonb not null default '[]' check (jsonb_typeof(common_mistakes) = 'array'),
  add column animation       jsonb check (animation is null or jsonb_typeof(animation) = 'object'),
  add column theme_keys      text[] not null default '{}',
  add column source_note     text,
  add column review_status   review_state not null default 'draft',
  add column reviewed_by     uuid references profiles (id) on delete set null,
  add column reviewed_at     timestamptz,
  add column updated_at      timestamptz not null default now();

-- 변형은 기본 드릴을 가리키고, 기본 드릴은 다른 드릴을 가리키지 않음
alter table drills add constraint drills_variant_shape
  check ((stage = 'standard' and hand is distinct from 'left') = (base_drill_id is null));
alter table drills add constraint drills_not_own_base check (base_drill_id is null or base_drill_id <> id);

-- 기존 행: 검수 상태와 난이도 단계를 옮김
update drills set review_status = case when is_reviewed then 'approved'::review_state else 'draft'::review_state end;
update drills set level = case difficulty when 'beginner' then 2 when 'intermediate' then 3 else 4 end
 where level is null;

-- 검수 상태가 바뀌면 엔진이 보는 is_reviewed와 난이도 구간을 맞춤
create or replace function sync_drill_derived() returns trigger
language plpgsql as $$
begin
  new.is_reviewed := (new.review_status = 'approved');
  if new.level is not null then
    new.difficulty := case when new.level <= 2 then 'beginner'::experience_level
                           when new.level = 3 then 'intermediate'::experience_level
                           else 'advanced'::experience_level end;
  end if;
  if new.review_status = 'approved' and new.reviewed_at is null then
    new.reviewed_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger drills_sync_derived before insert or update on drills
  for each row execute function sync_drill_derived();

-- 새로 넣거나 고치는 드릴부터 영역·난이도 필수 (기존 행은 seed/drills_v2.sql이 채움. 그 전까지 기존 행을 고치면 이 검사에 걸림)
alter table drills add constraint drills_area_level_required
  check (area is not null and level is not null) not valid;

create index on drills (area, level);
create index on drills (base_drill_id);

-- 드릴 사이 연결: 쉬운 버전, 어려운 버전, 함께 쓰기 좋은 드릴
create table drill_links (
  drill_id   uuid not null references drills (id) on delete cascade,
  linked_id  uuid not null references drills (id) on delete cascade,
  kind       drill_link_kind not null,
  primary key (drill_id, linked_id, kind),
  check (drill_id <> linked_id)
);

-- 근거 자료와 주제: 드릴은 문장을 옮기지 않고 여러 나라 자료에 공통으로 나오는 '주제'에 연결한다
create table drill_sources (
  key        text primary key check (key ~ '^[a-z0-9-]+$'),
  country    text not null check (country in ('US', 'UK', 'JP', 'AU', 'CA', 'INTL')),
  org        text not null,
  title      text not null,
  url        text not null check (url ~ '^https://'),
  note       text
);

create table drill_themes (
  key          text primary key check (key ~ '^[a-z0-9-]+$'),
  name         text not null,
  description  text not null
);

create table drill_theme_sources (
  theme_key   text not null references drill_themes (key) on delete cascade,
  source_key  text not null references drill_sources (key) on delete cascade,
  primary key (theme_key, source_key)
);

alter table drill_links          enable row level security;
alter table drill_sources        enable row level security;
alter table drill_themes         enable row level security;
alter table drill_theme_sources  enable row level security;

create policy "drill_links_read" on drill_links for select to authenticated
  using (exists (select 1 from drills d where d.id = drill_id and d.is_reviewed)
     and exists (select 1 from drills d where d.id = linked_id and d.is_reviewed));
create policy "drill_sources_read" on drill_sources for select to authenticated using (true);
create policy "drill_themes_read" on drill_themes for select to authenticated using (true);
create policy "drill_theme_sources_read" on drill_theme_sources for select to authenticated using (true);

grant select on drill_links, drill_sources, drill_themes, drill_theme_sources to authenticated;

-- 기술 태그 추가 (엔진은 기존 '워밍업'·'쿨다운' 이름으로 구간을 판단하므로 기존 이름은 바꾸지 않음)
insert into skills (id, name) values (13, '라이드'), (14, '드로우·페이스오프'), (15, '오프볼 움직임')
on conflict (id) do update set name = excluded.name;
