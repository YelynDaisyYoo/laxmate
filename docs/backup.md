# 운영 DB 백업과 복원

Supabase 무료 플랜에는 자동 백업이 없다. 그래서 GitHub Actions(`db-backup`)가 매일 03:17(한국 시간)에
운영 DB의 `public` 스키마를 덤프해 Cloud Storage에 올리고, 30일이 지난 파일은 버킷 규칙이 지운다.

- 스크립트: `scripts/db_backup.sh` (pg_dump custom 형식, 서버와 같은 메이저 버전의 공식 postgres 이미지 사용)
- 연결 주소: Secret Manager `database-url`. 스크립트가 트랜잭션 풀러(6543)를 세션 풀러(5432)로 바꿔 연결한다.
- 들어 있는 것: LaxMate 테이블 전체(구조와 데이터).
- 들어 있지 않은 것: Supabase Auth 사용자(`auth` 스키마), Storage 파일(팀 로고). 둘은 Supabase가 관리한다.
- 백업 파일에는 팀원 이름 등 개인정보가 들어 있다. GitHub, 채팅, 개인 PC에 남기지 않는다.

## 처음 한 번 설정 (Cloud Shell)

```bash
export PROJECT_ID=consummate-fold-517415-d3
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
export BUCKET=laxmate-db-backups-${PROJECT_NUMBER}
export BACKUP_SA=laxmate-backup@${PROJECT_ID}.iam.gserviceaccount.com
export GITHUB_REPO=YelynDaisyYoo/laxmate

# 1. 백업 버킷: 서울 리전, 공개 차단, 30일 뒤 자동 삭제
gcloud storage buckets create "gs://${BUCKET}" --project="$PROJECT_ID" \
  --location=asia-northeast3 --uniform-bucket-level-access --public-access-prevention
cat > /tmp/lifecycle.json <<'JSON'
{"rule": [{"action": {"type": "Delete"}, "condition": {"age": 30}}]}
JSON
gcloud storage buckets update "gs://${BUCKET}" --lifecycle-file=/tmp/lifecycle.json

# 2. 백업 전용 서비스 계정: DB 주소 읽기 + 버킷에 파일 올리기만 허용
gcloud iam service-accounts create laxmate-backup --project="$PROJECT_ID"
gcloud secrets add-iam-policy-binding database-url --project="$PROJECT_ID" \
  --member="serviceAccount:${BACKUP_SA}" --role=roles/secretmanager.secretAccessor
gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member="serviceAccount:${BACKUP_SA}" --role=roles/storage.objectCreator

# 3. GitHub 저장소가 이 계정으로 로그인할 수 있게 함 (배포와 같은 Workload Identity 풀)
gcloud iam service-accounts add-iam-policy-binding "$BACKUP_SA" --project="$PROJECT_ID" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/${GITHUB_REPO}"

echo "BACKUP_BUCKET=${BUCKET}"
echo "BACKUP_SA=${BACKUP_SA}"
```

4. GitHub 저장소 → Settings → Secrets and variables → Actions → **Variables**에 위에서 출력된
   `BACKUP_BUCKET`, `BACKUP_SA` 두 값을 추가한다(Secrets 아님). `GCP_PROJECT_ID`, `WIF_PROVIDER`는 배포용으로 이미 있다.
5. main에 합친 뒤 Actions → `db-backup` → **Run workflow**로 한 번 실행해 본다.
   `gcloud storage ls gs://<버킷>/daily/`에 파일이 보이면 된다.

## 직접 백업 (마이그레이션 전 등)

Cloud Shell에서 저장소를 받지 않고도 실행할 수 있다. `scripts/db_backup.sh` 내용을 `~/db_backup.sh`로
저장하고 실행 권한을 준 뒤:

```bash
DATABASE_URL="$(gcloud secrets versions access latest --secret=database-url --project=consummate-fold-517415-d3)" \
  ~/db_backup.sh ~/laxmate-manual-$(TZ=Asia/Seoul date +%F-%H%M).dump
```

## 복원

복원은 운영 DB를 덮어쓴다. 먼저 새 dev 프로젝트나 로컬 Postgres에 복원해 내용을 확인하고, 정말 필요할 때만 운영에 한다.

```bash
# 백업 목록과 받기
gcloud storage ls gs://<버킷>/daily/
gcloud storage cp gs://<버킷>/daily/laxmate-2026-12-20-0317.dump .

# 테이블 단위로 되돌리기 (예: schedules 데이터만)
pg_restore --list laxmate-2026-12-20-0317.dump | grep schedules
pg_restore --data-only --table=schedules --dbname="<세션 풀러 주소>" laxmate-2026-12-20-0317.dump

# public 스키마 전체를 되돌리기 (운영 중단을 공지한 뒤)
pg_restore --clean --if-exists --no-owner --dbname="<세션 풀러 주소>" laxmate-2026-12-20-0317.dump
```

복원 뒤에는 `supabase/tests/verify_project.sql`로 확인한다.
