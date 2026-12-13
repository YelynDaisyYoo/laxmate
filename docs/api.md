# LaxMate API (v2)

모든 요청은 `Authorization: Bearer <Supabase access token>`이 필요하다(`/health` 제외).
서버는 요청마다 그 사용자 권한으로 DB에 접근하므로, 누가 무엇을 보고 바꿀 수 있는지는 DB 규칙(RLS·함수·트리거)이 정한다.
오류 응답의 `detail`은 화면에 그대로 보여 줄 수 있는 한국어 문장이다.

| 상태 코드 | 뜻 |
|---|---|
| 400 | 규칙상 안 됨 (마지막 운영진 나가기, 팀 이름 불일치, 틀린 초대 코드) |
| 403 | 권한 없음 (운영진만, 올린 사람만, 응답 마감 지남) |
| 404 | 없거나 볼 수 없음 |
| 409 | 겹침 (등번호, 팀 이름, 같은 영상) |
| 422 | 입력값 오류 (유튜브가 아닌 링크, 비공개 영상, 검색 결과가 아닌 장소) |
| 429 | 초대 코드 입력 10분 5회 초과 |
| 502 / 503 | 카카오·유튜브 응답 없음 / 키 없음 |

## 팀
| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/teams` | 내가 속한 팀(승인 대기 포함) |
| POST | `/teams` | 팀 만들기 → 나는 운영진, 첫 초대 코드 포함 |
| GET·PATCH·DELETE | `/teams/{id}` | 팀 정보 / 수정(운영진) / 삭제(`?confirm_name=` 팀 이름) |
| GET | `/teams/{id}/members` | 팀원 명단. `display_name` = "본명 #등번호" |
| PATCH·DELETE | `/teams/{id}/members/{user_id}` | 승인·역할·등번호·직함 / 내보내기·나가기 |
| GET·POST | `/teams/{id}/invite` | 현재 초대 코드 / 새로 발급(이전 코드 즉시 무효) |
| POST | `/invites/preview` | 가입 전 미리보기(팀 카드, 인원, 초대한 사람) |
| POST | `/invites/join` | 코드·링크 토큰으로 참여 |

## 장소 (카카오 로컬 API, 이용 규정에 맞춘 저장)
카카오는 로컬 API 응답(주소, 좌표, 장소 이름)을 저장해 다시 쓰는 것을 허용하지 않는다. 그래서 장소 ID, 사용자가 입력한 검색어, 팀이 직접 적은 이름만 저장하고, 주소가 필요할 때마다 다시 검색한다.

| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/places/search?q=` | 카카오 키워드 검색 결과를 그대로 보여 줌(저장·캐시 안 함, `Cache-Control: no-store`) |
| POST | `/places` | `query`(사용자 검색어), `kakao_place_id`, `name`(팀이 적는 이름, 필수), `team_id`. 서버가 같은 검색어로 다시 검색해 그 ID가 있을 때만 저장 |
| GET | `/places/{id}/live` | 저장한 검색어로 다시 검색해 지금의 주소·좌표를 돌려줌(저장·캐시 안 함). 못 찾으면 `found: false` |
| PATCH | `/places/{id}` | 이름만 변경 |
| GET·DELETE | `/places`, `/places/{id}` | 내 장소·팀 장소 / 삭제 |

장소와 일정 응답의 `map_url`은 `https://place.map.kakao.com/<장소 ID>`이다(API 호출 없음). 프론트는 `/live` 응답을 화면에만 쓰고 브라우저 저장소나 오프라인 캐시에 넣지 않는다.

검색 오류: 키 문제 503, 호출 한도 429, 응답 없음 502.

## 일정과 참석
| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/schedules?from=&to=&team_id=` | 기간 안의 일정(내 것 + 내 팀). 장소, 내 응답, 참석 수 포함 |
| POST·PATCH·DELETE | `/schedules`, `/schedules/{id}` | 팀 일정은 운영진만 |
| PUT | `/schedules/{id}/rsvp` | 참석·미정·불참 (마감 전까지) |
| GET | `/schedules/{id}/rsvps` | 팀원 전체와 응답 |

## 훈련 영상 (유튜브 링크)
| 메서드 | 경로 | 내용 |
|---|---|---|
| POST | `/videos/resolve` | 링크 확인 미리보기(종류, 제목, 썸네일, 재생목록 영상 수) |
| POST | `/videos` | 추가. 서버가 링크를 다시 확인. 팀 없으면 항상 '나만' |
| GET | `/videos?team_id=&scope=all\|team\|mine&kind=&schedule_id=` | 목록(훈련한 날 최신순) |
| GET·PATCH·DELETE | `/videos/{id}` | 재생목록이면 `items`(Data API). 수정·삭제는 올린 사람과 운영진 |

## 훈련
| 메서드 | 경로 | 내용 |
|---|---|---|
| POST | `/sessions/generate` | 조건으로 훈련 만들기(규칙 + 선택적 LLM) |
| POST | `/sessions` | 저장. 드릴마다 `is_locked`(확정), `source`(generated·picked·swapped) |
| GET | `/sessions/{id}` | 저장한 훈련과 드릴 |
| PUT | `/sessions/{id}/items` | 편집 결과 저장(순서·시간·확정·출처) |
| POST | `/sessions/{id}/regenerate` | 한 구간 다시 만들기. 확정한 드릴은 같은 자리에 유지 |

## 드릴
| 메서드 | 경로 | 내용 |
|---|---|---|
| GET | `/drills?limit=&offset=` | 승인된 드릴 |

## 테스트
- `uv run pytest` — 단위 테스트. `TEST_DATABASE_URL`이 있으면 실제 Postgres로 위 흐름 전체를 확인하는 통합 테스트도 실행
- `supabase/tests/run_local.sh` — DB 규칙 확인(거절 14곳)
- CI(`api-ci`)는 Postgres 컨테이너로 둘 다 실행
