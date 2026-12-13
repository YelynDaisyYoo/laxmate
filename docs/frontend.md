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
  lib/                 로그인, 내 프로필, 팀 범위, 검증
  styles/tokens.css    디자인 토큰 (생성 파일)
```

## 진행 단계

1. 기반: 뼈대, 토큰, API 타입, 카카오 로그인, 앱 틀, CI
2. 가입·프로필·팀 (만들기, 초대 참여, 관리, 정보 수정)
3. 일정·참석·장소 선택
4. 훈련 만들기·편집, 드릴 라이브러리
5. 진행 모드(오프라인), 기록·통계, 훈련 영상
6. Cloudflare 배포, 카카오톡 공유, 마무리 점검
