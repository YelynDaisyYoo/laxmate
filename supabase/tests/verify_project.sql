-- Supabase SQL Editor에서 실행하는 적용 확인 쿼리 (dev·prod 공통). 정상: drills 300, approved 300, missing 0, sources 18, v2_tables 8, logo_bucket 1, rls 0, server t, anon f
select
  (select count(*) from drills) as drills,
  (select count(*) from drills where is_reviewed) as approved_drills,
  (select count(*) from drills where area is null or level is null) as drills_missing_area,
  (select count(*) from drill_sources) as sources,
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('team_members','team_invites','invite_attempts','places','schedule_rsvps',
                        'saved_drills','team_meeting_notes','training_videos')) as v2_tables,
  (select count(*) from storage.buckets where id = 'team-logos') as logo_bucket,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) as tables_without_rls,
  has_table_privilege('authenticated', 'public.drills', 'select') as server_can_read_drills,
  has_table_privilege('anon', 'public.drills', 'select') as anon_can_read_drills;
