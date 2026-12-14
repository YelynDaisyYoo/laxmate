# GCP 초기 설정 (한 번만)

LaxMate API를 Cloud Run에 자동 배포하기 위한 준비 작업이다. 명령어는 브라우저에서 바로 쓸 수 있는 **Cloud Shell**(GCP 콘솔 오른쪽 위 `>_` 버튼)에서 실행하는 것을 권장한다. Windows에 gcloud를 설치할 필요가 없다.

## 0. 프로젝트와 결제

1. https://console.cloud.google.com 에서 새 프로젝트 생성 (예: `laxmate`)
2. 결제 계정 연결. Cloud Run은 무료 구간 안에서도 결제 계정이 연결돼 있어야 한다
3. **예산 알림 설정**: 결제 → 예산 및 알림 → 월 예산(예: 5,000원)과 50%·90%·100% 알림

## 1. 변수 지정

```bash
export PROJECT_ID="laxmate-xxxxxx"        # 콘솔 상단의 프로젝트 ID
export REGION="asia-northeast3"           # 서울
export GITHUB_REPO="깃허브아이디/laxmate"   # 저장소 이름
gcloud config set project "$PROJECT_ID"
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
```

## 2. API 켜기와 이미지 저장소

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com

gcloud artifacts repositories create laxmate \
  --repository-format=docker --location="$REGION"
```

## 3. 서비스 계정 두 개

- `laxmate-api-runtime`: Cloud Run에서 API가 실행될 때 쓰는 계정. 비밀값 읽기만 가능
- `laxmate-deployer`: GitHub Actions가 배포할 때 쓰는 계정

```bash
gcloud iam service-accounts create laxmate-api-runtime
gcloud iam service-accounts create laxmate-deployer

export RUNTIME_SA="laxmate-api-runtime@${PROJECT_ID}.iam.gserviceaccount.com"
export DEPLOY_SA="laxmate-deployer@${PROJECT_ID}.iam.gserviceaccount.com"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${DEPLOY_SA}" --role="roles/run.admin"
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${DEPLOY_SA}" --role="roles/artifactregistry.writer"
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:${DEPLOY_SA}" --role="roles/iam.serviceAccountUser"
```

## 4. 비밀값 (DB 연결 문자열)

Supabase → Connect → **Transaction pooler** 연결 문자열(포트 6543)을 복사한다. 비밀번호 부분도 채운다.

```bash
read -s DATABASE_URL   # 붙여넣고 Enter (화면에 안 보임)
printf '%s' "$DATABASE_URL" | gcloud secrets create database-url --data-file=-
gcloud secrets add-iam-policy-binding database-url \
  --member="serviceAccount:${RUNTIME_SA}" --role="roles/secretmanager.secretAccessor"
```

## 5. GitHub → GCP 키 없는 로그인 (Workload Identity Federation)

서비스 계정 키 파일을 GitHub에 저장하지 않고, GitHub가 발급하는 토큰으로 이 저장소에서만 배포 계정을 쓸 수 있게 한다.

```bash
gcloud iam workload-identity-pools create github \
  --location=global --display-name="GitHub"

gcloud iam workload-identity-pools providers create-oidc laxmate-repo \
  --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='${GITHUB_REPO}'"

gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/${GITHUB_REPO}"

echo "WIF_PROVIDER=projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/providers/laxmate-repo"
echo "DEPLOY_SA=${DEPLOY_SA}"
echo "RUNTIME_SA=${RUNTIME_SA}"
```

## 6. GitHub 저장소 변수

GitHub 저장소 → Settings → Secrets and variables → Actions → **Variables** 탭에 추가한다. 모두 비밀값이 아니므로 Variables에 넣는다.

| 이름 | 값 |
| --- | --- |
| `GCP_PROJECT_ID` | 프로젝트 ID |
| `GCP_REGION` | `asia-northeast3` |
| `WIF_PROVIDER` | 5번에서 출력된 값 |
| `DEPLOY_SA` | 5번에서 출력된 값 |
| `RUNTIME_SA` | 5번에서 출력된 값 |
| `SUPABASE_URL` | `https://프로젝트.supabase.co` |
| `CORS_ORIGINS` | 프론트엔드 주소 (지금은 `http://localhost:3000`) |

## 7. 첫 배포 확인

main 브랜치에 push → Actions 탭에서 `api-ci` 통과 → `api-deploy` 실행 → 마지막 Smoke test 성공.

```bash
gcloud run services describe laxmate-api --region "$REGION" --format 'value(status.url)'
```

출력된 주소 뒤에 `/health`를 붙여 브라우저에서 열면 `{"status":"ok","env":"prod"}`가 보인다.

## 부록: Anthropic API 키 (AI 훈련 구성·피드백)

키가 없으면 서버는 규칙으로만 훈련을 짜고 피드백을 만든다. Max 요금제의 월 API 크레딧을 쓰는 경우:
claude.ai **설정 → 결제 → API credits → Link organization**으로 Console 조직을 연결하고, platform.claude.com **API Keys**에서 키를 만든다.

```bash
RUNTIME_SA=laxmate-api-runtime@consummate-fold-517415-d3.iam.gserviceaccount.com
read -rs ANTHROPIC_API_KEY   # 붙여넣고 Enter (화면에 안 보임)
printf '%s' "$ANTHROPIC_API_KEY" | gcloud secrets create anthropic-api-key --data-file=-
gcloud secrets add-iam-policy-binding anthropic-api-key \
  --member="serviceAccount:${RUNTIME_SA}" --role="roles/secretmanager.secretAccessor"
unset ANTHROPIC_API_KEY
```
`api-deploy`는 이 비밀이 있어야 배포된다.
