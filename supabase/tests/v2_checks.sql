-- 0004 동작 확인: 팀 만들기, 코드 참여·승인, 시도 제한, 등번호 중복, 권한, 영상, 로고 경로, 마지막 운영진, 팀 삭제
-- 각 "-> fail" 줄 바로 아래에 ERROR가 나와야 정상 (15곳)
\set ON_ERROR_STOP 0
-- users
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
insert into profiles (id,name,gender,experience,player_role,default_jersey) values
 ('00000000-0000-0000-0000-00000000000a','유예린','women','beginner','field',11),
 ('00000000-0000-0000-0000-00000000000b','김지수','women','intermediate','field',7),
 ('00000000-0000-0000-0000-00000000000c','박민아','women','beginner','goalie',1);
create function as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u)::text, false) $$;
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000a');
select name, league, affiliation from create_team('학교팀','women','school','주 2회 저녁 훈련','경기 용인시', true, null);
\echo -- direct insert should fail
insert into teams (name, created_by) values ('직접팀','00000000-0000-0000-0000-00000000000a');
select code ~ '^LAX-[A-HJ-NP-Z2-9]{4}$' code_ok, length(token) tok_len, max_uses from team_invites;
select set_config('t.code', (select code from team_invites limit 1), false);
-- B joins (pending)
select as_user('00000000-0000-0000-0000-00000000000b');
select status, jersey from join_team(lower(current_setting('t.code')), null);
\echo -- B (pending) cannot see team invites / other members
select count(*) as b_sees_members from team_members;
-- admin approves
select as_user('00000000-0000-0000-0000-00000000000a');
update team_members set status='active', title='주장' where user_id='00000000-0000-0000-0000-00000000000b';
\echo -- A sees B profile now
select name from profiles order by name;
-- C wrong codes x5 then locked
select as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin for i in 1..5 loop begin perform join_team('LAX-ZZZZ'); exception when others then null; end; end loop; end $$;
\echo -- 6th attempt -> too_many_attempts
select join_team(current_setting('t.code'));
\echo -- C cannot read team videos/invites
select count(*) c_invites from team_invites;
-- jersey duplicate
select as_user('00000000-0000-0000-0000-00000000000b');
\echo -- B tries to change own jersey to 11 (dup) -> fail
update team_members set jersey=11 where user_id='00000000-0000-0000-0000-00000000000b';
\echo -- B tries to make self admin -> fail
update team_members set role='admin' where user_id='00000000-0000-0000-0000-00000000000b';
\echo -- B edits team -> 0 rows
update teams set description='해킹' ;
-- videos
insert into training_videos (owner_id, team_id, kind, youtube_id, title, recorded_on, thumbnail_url)
 select '00000000-0000-0000-0000-00000000000b', id, 'playlist', 'PLx7Q2Mab_cd-EF12gh', '12/10 훈련 전체', '2026-12-10', 'https://i.ytimg.com/vi/abc/hqdefault.jpg' from teams;
\echo -- bad video id -> fail
insert into training_videos (owner_id, team_id, kind, youtube_id, title, recorded_on)
 select '00000000-0000-0000-0000-00000000000b', id, 'video', 'bad', 'x', '2026-12-10' from teams;
\echo -- team visibility without team -> fail
insert into training_videos (owner_id, kind, youtube_id, title, recorded_on, visibility) values ('00000000-0000-0000-0000-00000000000b','video','dQw4w9WgXcQ','x','2026-12-10','team');
select as_user('00000000-0000-0000-0000-00000000000a');
select count(*) a_sees_videos from training_videos;
select as_user('00000000-0000-0000-0000-00000000000c');
select count(*) c_sees_videos from training_videos;
-- logo path
select as_user('00000000-0000-0000-0000-00000000000a');
\echo -- bad logo path -> fail
update teams set logo_path='x/logo.png';
update teams set logo_path=id::text||'/logo-1734000000.webp' returning logo_path is not null as logo_ok;
\echo -- storage: admin upload ok, other folder fail
insert into storage.objects (bucket_id,name) select 'team-logos', id::text||'/logo-1.webp' from teams;
insert into storage.objects (bucket_id,name) values ('team-logos','11111111-1111-1111-1111-111111111111/logo-1.webp');
\echo -- last admin leave -> fail
delete from team_members where user_id='00000000-0000-0000-0000-00000000000a';
update team_members set role='admin' where user_id='00000000-0000-0000-0000-00000000000b';
delete from team_members where user_id='00000000-0000-0000-0000-00000000000a';
select as_user('00000000-0000-0000-0000-00000000000b');
\echo -- delete wrong name -> fail, right name -> ok
select delete_team((select id from teams), '학교');
select delete_team((select id from teams), '학교팀');
reset role;
select (select count(*) from teams) teams, (select count(*) from team_members) members, (select count(*) from training_videos) videos;
-- 참석 응답
reset role;
insert into teams (id,name,league,affiliation,created_by) values ('22222222-2222-2222-2222-222222222222','응답팀','women','club','00000000-0000-0000-0000-00000000000a');
insert into team_members values ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000a','admin','active',11);
insert into team_members (team_id,user_id) values ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000b');
insert into schedules (id,user_id,team_id,type,title,start_at,rsvp_deadline) values
 ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-00000000000a','22222222-2222-2222-2222-222222222222','training','열린 일정',now()+interval '2 days',now()+interval '1 day'),
 ('44444444-4444-4444-4444-444444444444','00000000-0000-0000-0000-00000000000a','22222222-2222-2222-2222-222222222222','training','마감된 일정',now()+interval '2 days',now()-interval '1 hour');
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000b');
insert into schedule_rsvps (schedule_id,user_id,status) values ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-00000000000b','going');
\echo -- rsvp after deadline -> fail
insert into schedule_rsvps (schedule_id,user_id,status) values ('44444444-4444-4444-4444-444444444444','00000000-0000-0000-0000-00000000000b','going');
select as_user('00000000-0000-0000-0000-00000000000c');
\echo -- outsider rsvp -> fail
insert into schedule_rsvps (schedule_id,user_id,status) values ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-00000000000c','going');
select count(*) c_sees_rsvps from schedule_rsvps;
reset role;
select code ~ '^LAX-[A-HJKMNP-Z2-9]{4}$' and code !~ '[L01IO]' as code_alphabet_ok from team_invites;
-- 이름 표시: 미리보기와 명단
reset role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000d');
insert into profiles (id,name,gender,experience,player_role,default_jersey) values ('00000000-0000-0000-0000-00000000000d','이서연','women','beginner','field',23);
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000a');
select set_config('t.code2', (select code from issue_team_invite('22222222-2222-2222-2222-222222222222')), false);
\echo -- outsider D: preview shows inviter "유예린 #11" and member count
select as_user('00000000-0000-0000-0000-00000000000d');
select team_name, member_count, inviter_name || ' #' || inviter_jersey as inviter from preview_invite(current_setting('t.code2'));
\echo -- outsider D cannot read roster or profiles directly (0 rows)
select count(*) d_roster from team_roster; select count(*) d_profiles_other from profiles where id <> auth.uid();
\echo -- jersey change shows up immediately in display_name
select as_user('00000000-0000-0000-0000-00000000000a');
update team_members set jersey = 10 where user_id = '00000000-0000-0000-0000-00000000000a' and team_id = '22222222-2222-2222-2222-222222222222';
select display_name from team_roster where team_id = '22222222-2222-2222-2222-222222222222' order by display_name;
reset role;
-- 드릴 300개: 영역별 개수, 승인 상태, 로그인 사용자가 보는 개수
reset role;
select area, count(*) from drills group by 1 order by 1;
select count(*) filter (where is_reviewed) approved, count(*) filter (where not is_reviewed) draft from drills;
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000a');
\echo -- signed-in user sees approved drills only (300)
select count(*) visible_drills from drills;
reset role;
-- 팀 훈련: 운영진은 고칠 수 있고, 팀원이 아니면 팀 훈련을 만들 수 없음
reset role;
insert into training_sessions (id,user_id,team_id,title,gender_mode,session_type,player_count,total_minutes,balls_available,generated_by)
 values ('55555555-5555-5555-5555-555555555555','00000000-0000-0000-0000-00000000000b','22222222-2222-2222-2222-222222222222','팀 훈련','women','team',8,60,10,'rule');
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000a');
\echo -- admin A edits the team session of B (1 row)
update training_sessions set title = '운영진이 고침' where id = '55555555-5555-5555-5555-555555555555' returning title;
select as_user('00000000-0000-0000-0000-00000000000d');
\echo -- outsider D creates a session for that team -> fail
insert into training_sessions (user_id,team_id,title,gender_mode,session_type,player_count,total_minutes,balls_available,generated_by)
 values ('00000000-0000-0000-0000-00000000000d','22222222-2222-2222-2222-222222222222','남의 팀','women','team',8,60,10,'rule');
reset role;
-- 팀 일정: 팀원이 아닌 사람은 그 팀 일정을 만들 수 없음
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000d');
\echo -- outsider D creates a schedule for that team -> fail
insert into schedules (user_id, team_id, type, title, start_at) values ('00000000-0000-0000-0000-00000000000d','22222222-2222-2222-2222-222222222222','training','남의 팀 일정', now());
reset role;
-- 장소(0008): 카카오 장소 ID와 검색어 없이 저장하면 거절, 주소·좌표 열은 없음
set role authenticated;
select as_user('00000000-0000-0000-0000-00000000000a');
\echo -- admin A saves a team place with kakao id and query (1 row)
insert into places (team_id, name, kakao_place_id, search_query)
 values ('22222222-2222-2222-2222-222222222222','외대 대운동장','123','외대 운동장')
 returning name, kakao_place_id;
\echo -- place without kakao id -> fail
insert into places (team_id, name, search_query)
 values ('22222222-2222-2222-2222-222222222222','아이디 없음','외대 운동장');
reset role;
\echo -- no stored address or coordinate columns (0)
select count(*) from information_schema.columns
 where table_name = 'places' and column_name in ('road_address','jibun_address','lat','lng');
