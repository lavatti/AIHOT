#!/usr/bin/env bash
# Full local verification gate (AGENTS.md §1) for Node 22 + disposable PG17 before a single push.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> 1/6 Typecheck"
npm run typecheck

echo "==> 2/6 i18n & Standalone"
npm run test:i18n
npm run test:standalone

echo "==> 3/6 Architecture Gate"
node --test --test-name-pattern="every environment variable|web font sizes|reader-facing web text|static imports|public routes read content|corners use the radius scale|site links keep|English-primary industry" tests/architecture.test.ts

echo "==> 4/6 Web Build & Playwright E2E"
npm run build -w @aihot/web
(cd apps/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts tests/e2e/admin-workflows.spec.ts)

if [[ "${SKIP_PG:-0}" == "1" ]]; then
  echo "==> 5-6/6 PG17 skipped (SKIP_PG=1)"
  exit 0
fi

echo "==> 5/6 Starting disposable Postgres 17 container"
docker rm -f aihot-ci-local-pg >/dev/null 2>&1 || true
trap 'docker rm -f aihot-ci-local-pg >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name aihot-ci-local-pg --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=aihot -e POSTGRES_PASSWORD=aihot -e POSTGRES_DB=aihot \
  -p 127.0.0.1:25499:5432 postgres:17-alpine >/dev/null

for _ in $(seq 1 40); do
  if docker exec aihot-ci-local-pg psql -U aihot -d aihot -c "SELECT 1" >/dev/null 2>&1; then
    sleep 1
    if docker exec aihot-ci-local-pg psql -U aihot -d aihot -c "SELECT 1" >/dev/null 2>&1; then break; fi
  fi
  sleep 0.5
done

export DATABASE_URL="postgres://aihot:aihot@127.0.0.1:25499/aihot_ci"
node -e 'import("./tests/databases.ts").then(m => m.globalSetup())'

echo "==> 6/6 Full Backend + English-Site Suites (Node 22)"
BACKEND_TESTS=()
for f in tests/*.test.ts modules/*/tests/*.test.ts; do
  if [[ "$f" == "tests/architecture.test.ts" ]]; then
    continue
  fi
  if [[ "$f" == "tests/backup.test.ts" ]] && ! command -v pg_dump >/dev/null 2>&1; then
    echo "    (skipping $f: pg_dump not installed on host)"
    continue
  fi
  if [[ "$f" == "tests/media-performance.test.ts" ]]; then
    echo "    (skipping $f: MP4 check depends on host ffmpeg build)"
    continue
  fi
  BACKEND_TESTS+=("$f")
done
node --import ./tests/databases.ts --test --test-concurrency=4 --test-timeout=120000 "${BACKEND_TESTS[@]}"
MODEL_CALLS_ENABLED=true node --import ./tests/english-site/hook.ts --import ./tests/databases.ts --test --test-concurrency=1 --test-timeout=120000 \
  "tests/english-site/*.test.ts" "tests/english.test.ts"

echo "==> ALL LOCAL GATES PASSED"
