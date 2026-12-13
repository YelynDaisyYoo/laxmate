# 프론트엔드 (web/)

Next.js 16 App Router를 **정적 사이트**(`output: "export"`)로 빌드한다. 모든 화면은 브라우저에서 그려지고,
데이터는 사용자의 Supabase 토큰으로 FastAPI 서버(`api/`)에 요청한다. Cloudflare가 `web/out/`을 그대로 서빙한다.

| 영역 | 선택 |
|---|---|
| 화면 | Next.js 16, React 19, TypeScript(strict), Tailwind CSS 4 |
| 디자인 | `design/tokens.json`(LaxMate 디자인 시스템) → `scripts/build-tokens.mjs` → `src/styles/tokens.css` |
| 서버 통신 | `api/openapi.json` → openapi-typescript → `src/lib/api/schema.d.ts`, openapi-fetch, TanStack Query |
| 로그인 | Supabase Auth 카카오(PKCE). 동의 항목은 닉네임·프로필 사진만 |
| 테스트 | Vitest + Testing Library, ESLint, 타입 검사, 빌드 (`web-ci`) |

## 처음 실행

```bash
cd web
cp .env.example .env.local   # 값 채우기 (아래)
npm install
npm run dev                  # http://localhost:3000
```

`.env.local`에 넣는 값은 모두 브라우저에 공개되는 값이다. 비밀 값(DB 주소, 카카오 REST 키, 클라이언트 시크릿)은 넣지 않는다.

| 이름 | 값 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | dev 프로젝트 → Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | dev 프로젝트 → Project Settings → API Keys → `anon` `public` |
| `NEXT_PUBLIC_API_URL` | 로컬 API면 `http://localhost:8000`, 배포 API면 Cloud Run 주소 |
| `NEXT_PUBLIC_KAKAO_JS_KEY` | 카카오 앱 JavaScript 키 (카카오톡 공유, 6단계) |

## 로그인 설정 (Supabase, dev·prod 각각)

1. Authentication → URL Configuration
   - Site URL: 배포 주소 (dev는 `http://localhost:3000`)
   - Redirect URLs: `http://localhost:3000/auth/callback/**`, 배포 주소 `/auth/callback/**`
2. Authentication → Sign In / Providers → Kakao
   - Client ID: 카카오 REST API 키, Client Secret: 카카오 로그인 클라이언트 시크릿
   - **Allow users without an email** 켜기 (카카오 동의 항목에 이메일을 넣지 않음)
3. API 서버의 `CORS_ORIGINS`에 프론트 주소를 넣는다 (Cloud Run 환경 변수, 쉼표로 여러 개).

## 서버 API가 바뀌면

```bash
cd api && uv run python scripts/dump_openapi.py   # api/openapi.json 갱신
cd ../web && npm run api:types                    # 타입 다시 생성
```

CI가 두 파일이 최신인지 확인한다.

## 구조

```
web/src/
  app/                 화면(라우트). (app)/ 아래는 로그인·프로필이 있어야 들어가는 탭 화면
  components/ui/       버튼, 입력, 세그먼트, 로딩·오류·빈 상태
  components/shell/    앱 틀(모바일 하단 탭바, PC 사이드바), 팀 범위 선택, 로그인 가드
  lib/api/             API 클라이언트, 생성된 타입
  components/training/ 훈련 편집(스테퍼, 드릴 고르기)
  lib/                 로그인, 내 프로필, 팀 범위, 드릴·훈련 훅, 편집 중인 훈련(draft), 검증
  styles/tokens.css    디자인 토큰 (생성 파일)
```

## 진행 단계

1. 기반: 뼈대, 토큰, API 타입, 카카오 로그인, 앱 틀, CI
2. 가입·프로필·팀 (만들기, 초대 참여, 관리, 정보 수정)
3. 일정·참석·장소 선택
4. 훈련 만들기·편집, 드릴 라이브러리
5. 진행 모드(오프라인), 기록·통계, 훈련 영상
6. Cloudflare 배포, 카카오톡 공유, 마무리 점검

## 훈련 만들기·드릴 (4단계)

- **드릴 목록**은 `GET /drills` 한 번으로 300개를 모두 받아 앱 안에서 검색·필터한다(영역, 인원, 난이도, 골리 없이, 변형 포함). 기본으로는 기본 드릴만 보이고, 검색하면 변형도 함께 나온다.
- **새 훈련 폼**의 조건(집중 영역 최대 2개, 접촉 수준, 약한 손 포함, 주 사용 손, 수준)은 `0011`부터 훈련에 함께 저장된다. 그래야 나중에 누가 다시 만들어도 같은 조건으로 돈다.
  - 접촉 수준은 리그 규칙보다 높게 고를 수 없다(여자 → 중간까지, 혼성 → 접촉 없음). 서버 엔진도 둘 중 낮은 쪽을 쓴다.
  - 약한 손을 켜면 메인 구간에 약한 손 변형 드릴이 하나 이상 들어간다. 끄면 반대 손 변형은 후보에서 빠진다.
- **편집 중인 훈련**은 `sessionStorage`(`laxmate.training-draft`)에 둔다. 드릴 상세를 보고 돌아와도, 새로고침해도 이어진다. 탭을 닫거나 저장하면 사라진다.
  - 저장 전 편집(다시 만들기, 비슷한 드릴로 교체)은 저장하지 않는 API를 쓴다: `POST /sessions/rebuild`, `POST /sessions/alternatives`.
  - 직접 넣은 드릴은 자동으로 확정(자물쇠)된다. 확정한 드릴은 다시 만들어도 그대로 남는다.
- **일정 ↔ 훈련**: 일정 만들기에서 "연결할 훈련"을 고르면 일정 상세에 훈련이 보이고, 훈련 목록은 연결된 다음 일정 날짜로 "예정된 훈련"을 묶는다.
- 아직 없는 것: 템플릿(목업의 "템플릿으로 저장"), 기록 기반 추천 문구("최근 부족했던 수비 드릴…"), 드릴 그림·애니메이션(데이터가 아직 없음). 기록은 5단계에서 붙인다.

## 진행 모드·기록·영상 (5단계)

- **진행 모드**(`/training/run?id=`): 시작 전에 훈련과 드릴 설명을 모두 받아 휴대폰(`localStorage`의 `laxmate.run`)에 둔다. 시작한 뒤에는 인터넷이 끊겨도, 브라우저를 닫았다 열어도 이어진다.
  - 드릴마다 남은 시간, 일시정지, 이전·건너뛰기·다음, 끝내기(끝낸 것으로 / 여기까지만 / 기록 없이 그만두기).
  - 진행 중에는 화면 꺼짐을 막는다(Wake Lock, 지원하는 브라우저만).
  - 일정에서 시작하면(`&schedule=`) 기록이 그 일정에 연결되고, 기록 화면에 참석 인원이 보인다.
- **기록 보내기**: 끝난 기록은 먼저 휴대폰의 대기열(`laxmate.outbox`)에 들어가고, 연결될 때마다(시작할 때, 온라인이 될 때, 1분마다) 보낸다. 같은 기록은 `client_key`로 서버에 한 번만 저장된다.
- **기록·피드백**: 집중·자신감(1~5), 소감. 피드백은 LLM이 설정돼 있으면 AI가, 아니면 규칙이 만든다(화면에 "AI 생성"/"규칙으로 정리"로 구분). 기록은 본인만 본다.
- **기록 탭**: 주·월·전체 훈련 시간, 영역별 비중(끝낸 드릴 기준), 약한 손 비중, 최근 6주 집중·자신감.
- **훈련 영상**: 유튜브 링크(영상·재생목록)만 저장. 일정에 연결하면 일정 상세에 "경기 영상"/"영상"으로 보인다.
- **오프라인·설치**: `public/sw.js`가 앱 파일과 한 번 연 화면을 저장한다(API 응답은 저장하지 않음). `manifest.webmanifest`와 아이콘으로 홈 화면에 설치할 수 있다. 훈련 탭에 설치 안내 카드(닫으면 다시 안 보임).
- 아직 없는 것: 드릴 그림·애니메이션(데이터 없음), 팀 리포트(운영진용 팀 통계), 기록 화면의 "팀" 피드백 탭.

## 배포·공유·홈 (6단계)

- **배포**: `web-deploy` 워크플로가 `main`의 웹을 Cloudflare Pages에 올린다. 처음 한 번 할 일은 `docs/deploy-web.md`.
- **공유**: 일정 공유·미응답 알림·팀 초대는 공유 시트(카카오톡 카드, 링크 복사, 휴대폰 공유 메뉴)로 보낸다. 카카오톡 버튼은 `NEXT_PUBLIC_KAKAO_JS_KEY`가 있을 때만 보인다.
- **홈**: 연결된 훈련이 있는 가장 가까운 훈련 일정(없으면 최근 만든 훈련)을 카드로 보여 주고 바로 진행 모드로 시작한다. 그 다음 일정은 참석·불참을 바로 누를 수 있다. 보내지 못한 기록과 설치 안내도 여기 보인다.
- 아직 없는 것: 홈의 "지난 미팅에서 정한 것"(미팅 요약 기능이 아직 없음).
