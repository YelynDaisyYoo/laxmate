-- 0005: 테이블 접근 권한을 직접 부여
-- 서버(FastAPI)는 요청마다 `authenticated` 역할로 바꿔 쿼리한다(api/app/db.py).
-- Supabase의 "새 테이블에 API 접근 자동 부여"를 꺼 두어도 동작하도록 권한을 여기서 명시한다.
-- 어떤 행을 볼 수 있는지는 여전히 RLS가 정한다. 여기서는 테이블에 손댈 수 있는지만 정한다.
-- anon(로그인 안 한 사용자)에게는 아무 테이블도 열지 않는다.

grant usage on schema public to authenticated;

-- 읽기 전용: 드릴 DB
grant select on skills, drills, drill_skills to authenticated;

-- 읽기·쓰기 (행 단위 제한은 RLS)
grant select, insert, update, delete on
  profiles, teams, team_members, team_invites, places,
  training_sessions, session_drills, workout_logs, log_drills, ai_feedbacks,
  schedules, schedule_rsvps, share_requests, saved_drills,
  team_meeting_notes, training_videos
to authenticated;

-- 사용량 기록은 추가·조회만 (삭제로 한도를 우회하지 못하게)
grant select, insert on usage_logs to authenticated;

-- 이름 표시용 뷰
grant select on team_roster to authenticated;

-- 함수 안에서만 쓰는 테이블은 직접 열지 않음
revoke all on invite_attempts from authenticated, anon;

-- anon에는 public 스키마의 테이블·뷰를 열지 않음 (자동 부여가 켜져 있던 경우를 되돌림)
revoke all on all tables in schema public from anon;
