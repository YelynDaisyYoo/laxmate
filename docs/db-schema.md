# LaxMate DB 구조 (v2)

Supabase Postgres. 마이그레이션은 `supabase/migrations/`에 순서대로 있다.

| 파일 | 내용 |
|---|---|
| `0001_schema.sql` | v1 기본 스키마: 프로필, 팀(이름만), 드릴, 훈련, 기록, AI 피드백, 일정, 공유, 사용량 |
| `0002_rls.sql` | v1 RLS: 본인 데이터만, 드릴은 읽기 전용 |
| `0003_session_target_skills.sql` | 훈련 목표 기술 최대 3개 |
| `0004_v2_teams_places_videos.sql` | v2: 팀 프로필·팀원·초대, 장소, 참석 응답, 저장 드릴, 확정 드릴·드릴 출처, 미팅 요약, 훈련 영상, 팀 로고 저장소 |
| `0005_api_grants.sql` | 서버가 쓰는 `authenticated` 역할에 테이블 권한을 직접 부여, `anon`에는 아무것도 열지 않음 |
| `0006_drill_model_v2.sql` | 드릴 구조 v2: 영역 10개, 기본·변형, 난이도 1~5, 손, 장비, 코칭 포인트·흔한 실수, 애니메이션, 검수 3단계, 근거 주제·출처, 연결 드릴 |
| `0007_team_session_admin.sql` | 팀 훈련은 그 팀 운영진도 수정, 팀원이 아니면 팀 훈련을 못 만듦, 팀 일정은 운영진만 만듦 |
| `0010_join_uses_team_setting.sql` | 초대 코드로 참여할 때 승인 여부를 코드 발급 시점이 아니라 지금 팀 설정으로 정함, '이미 팀원' 오류 문구 한국어로 |
| `0011_session_form_v2.sql` | 새 훈련 폼 조건(집중 영역 최대 2개, 접촉 수준, 약한 손 포함, 주 사용 손, 경험 수준)을 훈련에 저장. 부분 재생성이 같은 조건으로 돌아가게 함 |
| `0009_revoke_anon.sql` | 로그인하지 않은 사용자(anon)와 PUBLIC의 테이블 권한을 모두 거둠. 자동 권한 부여가 켜진 프로젝트에서 새 테이블에 다시 붙지 않게 기본 권한도 바꿈 |
| `0012_logs_v2.sql` | 훈련 기록이 그때의 드릴·구간·시간을 직접 남김(훈련을 고쳐도 기록이 지워지지 않음), 기록에 팀·일정·진행 시간·오프라인 키 추가, 피드백은 기록당 하나(근거 기록 수, 규칙/LLM) |
| `0013_levels_game_names_templates.sql` | 실력 4단계(입문 추가), 게임 구간, 진행 방법 단계 제목, 훈련 템플릿(`is_template`). 단계 제목 데이터는 `seed/drills_ko.sql`(운영 DB는 `drills_ko_part1~3.sql`) |
| (데이터) `seed/drill_diagrams.sql` | 드릴 300개의 코트 그림(`drills.animation`). 기본 드릴 203개를 그리고 변형 97개는 기본 그림에 빈 첫 장면을 붙여 씀. `supabase/drills/build_diagrams.py`가 만들며 운영 DB는 `drill_diagrams_part1~3.sql` |
| `0015_team_report_and_drill_review.sql` | 팀 리포트 함수(`team_report`, 운영진만), 서비스 관리자(`app_admins`)·드릴 검수(`review_drill`, `drill_reviews` 이력) |
| `0014_video_durations.sql` | 영상 길이(`training_videos.duration_seconds`). 유튜브 Data API로 추가할 때 채우고, 예전 영상은 처음 열 때 채운다 |
| `0008_places_kakao_ids.sql` | 장소를 카카오 규정에 맞게: 주소·좌표 열 삭제, `kakao_place_id`·`search_query`·팀이 적은 `name`만 저장 |

## 관계도

```mermaid
erDiagram
  profiles ||--o{ team_members : "소속"
  teams ||--o{ team_members : "팀원"
  teams ||--o{ team_invites : "초대 코드"
  teams ||--o{ places : "팀 장소"
  profiles ||--o{ places : "개인 장소"
  teams |o--o| places : "기본 훈련 장소"
  teams ||--o{ schedules : "팀 일정"
  schedules ||--o{ schedule_rsvps : "참석 응답"
  profiles ||--o{ schedule_rsvps : ""
  places |o--o{ schedules : "장소"
  teams |o--o{ training_sessions : "팀 훈련"
  training_sessions ||--o{ session_drills : "드릴 (확정 여부)"
  profiles ||--o{ saved_drills : "저장"
  drills ||--o{ saved_drills : ""
  teams ||--o{ team_meeting_notes : "미팅 요약"
  schedules |o--o{ team_meeting_notes : ""
  profiles ||--o{ training_videos : "올린 사람"
  teams |o--o{ training_videos : "팀 영상"
  schedules |o--o{ training_videos : "훈련 날"
  workout_logs |o--o{ training_videos : "개인 기록"
```

## v2에서 추가한 것

### 팀
- **teams**에 추가: `league`(여자·남자), `affiliation`(학교·클럽), `description`(80자), `region`, `logo_path`, `home_place_id`, `requires_approval`, `updated_at`.
  - v1에서 만든 팀은 리그·소속이 비어 있어도 둔다. 새로 만들거나 고칠 때부터 필수(`not valid` 제약).
- **team_members**: 한 사람이 여러 팀에 속하고, 팀마다 등번호가 다르다.
  - 역할 `admin`(운영진)·`member`, 상태 `pending`(승인 대기)·`active`.
  - 같은 팀의 활동 팀원끼리 등번호가 겹치지 않음(부분 유니크 인덱스).
  - 마지막 운영진은 다른 팀원을 운영진으로 정해야 나가거나 강등될 수 있음(트리거).
  - 본인은 등번호만 바꿀 수 있고, 역할·상태·직함은 운영진만.
  - v1의 `profiles.team_id`는 팀원 행으로 옮기고 호환용으로 남김.
- **team_invites**: `LAX-` + 4자리(헷갈리는 0·O·1·I·L을 뺀 31종, DB 함수가 `gen_random_bytes`로 생성), 링크 토큰 22자, 7일·30회, 회수 시각.
- 가입 승인은 기본 꺼짐(`requires_approval = false`). 운영진이 켜면 코드로 들어온 사람은 승인 대기.
- **invite_attempts**: 코드 입력 실패를 기록해 10분에 5회까지만 허용.

### 함수 (security definer, 로그인 사용자만 실행)
| 함수 | 하는 일 |
|---|---|
| `create_team(...)` | 팀 + 만든 사람의 운영진 자격 + 첫 초대 코드를 한 번에 |
| `join_team(code_or_token, jersey)` | 코드·링크로 참여. 승인 필요 팀이면 대기. 틀린 코드면 null |
| `issue_team_invite(team)` | 새 코드 발급, 이전 코드 회수 (운영진) |
| `delete_team(team, confirm_name)` | 팀 이름을 정확히 입력해야 삭제 (운영진) |
| `preview_invite(code_or_token)` | 아직 팀원이 아닌 사람에게 팀 정보·인원·초대한 사람(본명·등번호)을 보여 줌. 시도 제한 공유 |
| `is_team_member`, `is_team_admin`, `shares_team` | RLS 정책에서 쓰는 권한 확인 |

### 사람 이름 표시 ("본명 #등번호")
- 이름 글자를 다른 테이블에 복사해 두지 않는다. 화면마다 `profiles.name` + 그 팀의 `team_members.jersey`로 만든다.
- 뷰 `team_roster`의 `display_name`이 이 값이다(RLS 그대로 적용, 같은 팀 팀원만 보임). 이름이나 등번호를 바꾸면 모든 화면에 바로 반영된다.
- 등번호가 없으면 본명만, 개인 모드는 `profiles.default_jersey`, 팀을 나간 사람이 올린 영상은 본명만 보여 준다.
- 영상·초대·미팅 요약에는 사람의 id만 저장한다(`owner_id`, `created_by`, `decisions[].owner_id`).

### 장소
- **places**: 카카오 로컬 API 이용 규정에 맞춰 `name`(팀이 직접 적은 이름), `kakao_place_id`, `search_query`(사용자가 입력한 검색어)만 저장한다. 주소·좌표·카카오 장소 이름은 저장하지 않고, 볼 때마다 저장한 검색어로 다시 검색한다.
  - 새 행은 장소 ID와 검색어가 모두 있어야 함(`places_kakao_required`). 팀 장소는 운영진이 관리하고 팀원이 봄.
  - 0004에서 주소·좌표를 저장하는 구조로 만들었다가 0008에서 바꿈. 카카오 FAQ와 데브톡 답변이 응답 데이터와 그것을 가공한 값의 저장을 허용하지 않기 때문.
- **schedules**에 `place_id`, `rsvp_deadline`(응답 마감) 추가, 일정 종류에 `friendly`(친선전) 추가. 팀 일정은 팀원이 보고 운영진이 관리.
- **schedule_rsvps**: 팀 일정 참석 응답(참석·미정·불참). 팀원은 현황을 보고, 본인 응답은 마감 전까지만 쓰고 바꿈.

### 훈련·드릴
- **session_drills.is_locked**: 확정(자물쇠)한 드릴. 다시 만들어도 유지.
- **session_drills.source**: `generated`(AI·자동 구성) · `picked`(직접 선택) · `swapped`(교체). AI 훈련 유지율 지표에 씀.
- **training_sessions.team_id**: 팀 훈련. 저장한 팀 훈련은 팀원이 볼 수 있음.
- **saved_drills**: 드릴 저장(책갈피).

### 팀 미팅 요약 (F-20)
- **team_meeting_notes**: 요약, 정한 것(`decisions` 배열: 내용 + 담당자), 동의 인원. 원본 음성은 저장하지 않음.

### 훈련 영상 (선택 기능)
- **training_videos**: 유튜브 영상 또는 재생목록 하나.
  - 영상 파일은 받지 않고 **유튜브 ID만** 저장한다. 영상 11자, 재생목록 13~64자 형식을 DB에서 검사.
  - `recorded_on`(훈련한 날)은 필수, `schedule_id`(팀 일정)·`log_id`(개인 기록) 연결은 선택.
  - 공개 범위 `team`(팀원 전체)·`private`(나만). 팀 공개는 팀이 있어야 함.
  - 올린 사람은 수정·삭제, 운영진은 팀 영상을 정리(수정·삭제)할 수 있음.
  - 썸네일은 `i.ytimg.com` 주소만 허용. 영상은 시작 시각(`start_seconds`)을 저장할 수 있음.

### 팀 로고 저장소
- 버킷 `team-logos`(공개 읽기), 2MB 이하, `image/png`·`image/jpeg`·`image/webp`만.
- 경로는 `<team_id>/logo-<숫자>.webp`. 그 팀 운영진만 올리고 바꾸고 지움.
- 앱이 올리기 전에 정사각형으로 자르고 512×512 WebP로 바꾼다. SVG·GIF·HEIC는 받지 않음.

### 드릴 (0006)
- 영역 10개: 기본기, 공격, 수비, 어질리티·컨디셔닝, 클리어, 라이드, 골리, 게임형, 워밍업·회복, 드로우·페이스오프
- 변형은 `base_drill_id`로 기본 드릴을 가리킴. `stage`(쉬움·기본·어려움), `hand`(오른손·왼손 쌍)
- `level`(1~5)을 정하면 엔진이 쓰는 `difficulty`(초급 1~2, 중급 3, 고급 4~5)가 트리거로 맞춰짐
- `review_status`(draft·in_review·approved)를 바꾸면 `is_reviewed`가 따라감. 승인된 드릴만 훈련 생성과 사용자 화면에 나옴
- `theme_keys`: 드릴의 근거 주제. 주제마다 출처(`drill_theme_sources` → `drill_sources`)가 연결됨. 드릴 문장은 어떤 자료에서도 옮기지 않음
- `drill_links`: 쉬운·어려운 버전, 함께 쓰기 좋은 드릴
- `animation`: 위에서 본 이동 그림 데이터. 아직 비어 있음
- 데이터는 `supabase/drills/`에서 만들고 `python3 supabase/drills/build.py`로 `supabase/seed/drills_v2.sql`을 생성. 검수 목록은 `supabase/drills/REVIEW.md`
- 엔진은 같은 기본 드릴 계열(기본+변형)을 한 훈련에 두 번 넣지 않음

## 기획서와 이름이 다른 것

기획서 초안의 이름 대신 v1에서 이어 온 테이블을 그대로 쓴다.

| 기획서 | 실제 테이블 |
|---|---|
| `trainings` → `training_blocks` → `training_slots` | `training_sessions` → `session_drills`(`phase`로 워밍업·메인·쿨다운 구분) |
| 슬롯 `locked`, `source` | `session_drills.is_locked`, `session_drills.source` |
| `events`, `event_rsvps` | `schedules`, `schedule_rsvps` |
| `owner_type`(개인·팀) | `team_id`가 비었으면 개인, 있으면 팀 |

## 로컬 확인

```bash
PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres ./supabase/tests/run_local.sh
```

`supabase/tests/local_stub.sql`이 Supabase의 auth·storage·역할을 흉내 낸다. `v2_checks.sql`의 "-> fail" 줄 아래마다 오류가 나와야 정상(14곳). 끝부분의 미리보기·명단·드릴 개수는 결과 값을 눈으로 확인.

## Supabase 프로젝트 설정

- Enable Data API: 켜기(지금 운영 DB와 맞춤). v2 화면이 모두 FastAPI를 거치게 되면 끄는 것을 검토
- Grant API access to new tables automatically: 끄기. 권한은 `0005`처럼 마이그레이션에 직접 적는다
- Enable RLS on new tables automatically: 켜기. 정책을 깜빡한 새 테이블은 아무도 못 읽게 막힘

## 운영 DB에 적용

적용 전에 `docs/backup.md`의 '직접 백업'으로 운영 DB를 한 번 백업한다(무료 플랜이라 Supabase 자동 백업이 없음).

아직 운영 DB에는 적용하지 않았다. Supabase 대시보드 → SQL Editor에서 `0004`, `0005`, `0006`, `0007`, `0008`, `0009`, `0010`, `0011`, `0012`, `0013`, `0014`, `0015`, 그다음 `supabase/seed/drills_v2_part1~4.sql`, `drills_ko_part1~3.sql`, `drill_diagrams_part1~3.sql`을 순서대로 실행한다.
새 개발용 DB는 `0001`~`0015`와 `drills_v2` 파트 1~4, `drills_ko` 파트 1~3, `drill_diagrams` 파트 1~3만 실행하면 된다(v1 `seed.sql`의 53개가 `drills_v2.sql`에 같은 id로 들어 있음).
서버 코드는 `0006` 이후의 `drills.base_drill_id`를 읽으므로, 운영 DB에 `0006`을 적용한 뒤에 main에 합친다.
기존 데이터를 지우는 문장은 없다. 0008은 places의 주소·좌표 열을 지우는데, 운영 DB에는 places 테이블이 0004에서 처음 생기므로 지울 값이 없다.
