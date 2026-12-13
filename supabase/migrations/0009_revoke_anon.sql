-- 0009: 로그인하지 않은 사용자(anon)의 테이블 권한을 모두 거둔다.
--
-- 0005에서 anon 권한을 거뒀지만, "새 테이블에 API 권한 자동 부여"가 켜진 프로젝트(prod)에서는
-- 0005 이후에 만든 테이블(0006의 drill_sources 등)에 anon 권한이 다시 붙는다.
-- 또 PUBLIC(모든 역할)에 준 권한이 있으면 anon도 그 권한을 갖는다.
-- 행을 볼 수 있는지는 RLS가 막고 있지만(anon용 정책 없음), 권한 자체를 닫아 둔다.
-- 서버는 authenticated 역할로 접근하고, 그 권한은 0005·0006에서 직접 부여했으므로 영향이 없다.
-- 몇 번 실행해도 결과가 같다.

revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all tables    in schema public from public;

-- 앞으로 이 프로젝트에서 만드는 테이블에도 anon 권한이 자동으로 붙지 않게 한다.
alter default privileges for role postgres in schema public revoke all on tables    from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;

-- 확인: 0이어야 한다.
select count(*) as anon_table_grants
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'PUBLIC');
