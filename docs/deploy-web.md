# 웹 배포 (Cloudflare Pages)

`main`에서 `web-ci`가 통과하면 `web-deploy` 워크플로가 `web/`을 운영 설정으로 빌드해 Cloudflare Pages(`laxmate` 프로젝트)에 올린다. 아래 설정이 없으면 워크플로는 조용히 건너뛴다.

## 처음 한 번

1. **Cloudflare 계정** — https://dash.cloudflare.com 에서 무료로 가입(카드 불필요).
2. **계정 ID** — 대시보드 왼쪽 메뉴 *Workers & Pages* → 오른쪽 *Account ID* 복사.
3. **API 토큰** — 오른쪽 위 프로필 → *My Profile* → *API Tokens* → *Create Token* → *Create Custom Token*
   - 권한: `Account` · `Cloudflare Pages` · `Edit` 하나만
   - Account Resources: 내 계정
   - 만든 토큰은 한 번만 보인다. 채팅·문서에 붙여 넣지 말고 바로 GitHub에 넣는다.
4. **GitHub 저장소 설정** — *Settings → Secrets and variables → Actions*
   - Secrets: `CLOUDFLARE_API_TOKEN` = 3번 토큰
   - Variables:
     | 이름 | 값 |
     |---|---|
     | `CLOUDFLARE_ACCOUNT_ID` | 2번 계정 ID |
     | `SUPABASE_URL` | (이미 있음) prod Supabase 주소 |
     | `SUPABASE_ANON_KEY` | prod Supabase *Project Settings → API → anon public* 키 (공개 키) |
     | `API_URL` | `https://laxmate-api-187046491526.asia-northeast3.run.app` |
     | `KAKAO_JS_KEY` | 카카오 앱 *앱 키 → JavaScript 키* (공개 키, 카카오톡 공유용) |
5. **첫 배포** — *Actions → web-deploy → Run workflow*. 끝나면 로그 마지막에 주소가 나온다(보통 `https://laxmate.pages.dev`).
6. **주소 등록**
   - GitHub Variables: `WEB_URL` = 배포 주소, `CORS_ORIGINS` = 배포 주소(로컬 개발도 쓰려면 `https://laxmate.pages.dev,http://localhost:3000`) → *Actions → api-deploy → Run workflow*로 서버에 반영
   - Supabase(prod) *Authentication → URL Configuration*: Site URL = 배포 주소, Redirect URLs에 `배포주소/auth/callback/**` 추가, 옛 `laxmate.vercel.app` 주소 삭제
   - 카카오 개발자 콘솔 *앱 → 플랫폼 → Web → 사이트 도메인*에 배포 주소 추가 (카카오톡 공유에 필요). 카카오 로그인 Redirect URI는 Supabase 주소라 바꾸지 않는다.

## 확인
- 배포 주소에서 카카오 로그인 → 홈 → 훈련 만들기 → 진행 모드 → 기록까지 한 번 돌린다.
- 휴대폰에서 "홈 화면에 추가" 후 비행기 모드로 진행 모드를 열어 본다.
