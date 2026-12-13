#!/usr/bin/env bash
# Local test stack for AIHOT: its own Compose project (aihot-test), images, PostgreSQL, volumes and network.
# Built from docker-compose.yml plus docker-compose.test.yml and docker-compose.test.env; see docs/test-stack.md.
#
# Nothing here removes volumes: no `down -v`, no prune. `stop` and `down` keep every volume.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=aihot-test
WEB_PORT="${AIHOT_TEST_PORT:-3100}"
DB_PORT="${AIHOT_TEST_DB_PORT:-5433}"
NODE_IMAGE="node:24-trixie-slim"
ENV_FILE=docker-compose.test.env

# Every call names the project, the env file and both compose files, so no .env or other project is picked up.
compose() {
  docker compose -p "$PROJECT" --env-file "$ENV_FILE" -f docker-compose.yml -f docker-compose.test.yml "$@"
}

# Read one value from the committed test env file (the file holds only throwaway values).
test_env() {
  sed -n "s/^$1=//p" "$ENV_FILE"
}

wait_for_site() {
  for _ in $(seq 1 90); do
    curl -fsS -o /dev/null "http://127.0.0.1:${WEB_PORT}/api/health" 2>/dev/null && return 0
    sleep 2
  done
  echo "The test site did not answer on 127.0.0.1:${WEB_PORT} within 3 minutes." >&2
  compose logs --tail 80 >&2 || true
  return 1
}

# Backend and standalone tests run in a Node container on the host network, against this stack's PostgreSQL.
# Node modules live in a named volume of their own (aihot-test-node_modules), not in the repository.
run_in_node() {
  docker run --rm --network host \
    -v "$PWD:/app" -v aihot-test-node_modules:/app/node_modules -w /app \
    -e DATABASE_URL="postgres://aihot:$(test_env POSTGRES_PASSWORD)@127.0.0.1:${DB_PORT}/aihot_test" \
    -e SITE_URL="http://127.0.0.1:3000" -e API_BASE_URL="http://127.0.0.1:3001" \
    -e SESSION_SECRET="ci-session-secret-0123456789abcdef" -e IMG_PROXY_SIGN_SECRET="ci-img-secret-0123456789abcdef" \
    "$NODE_IMAGE" bash -c "apt-get update -qq && apt-get install -y -qq --no-install-recommends git openssl postgresql-client >/dev/null && git config --global --add safe.directory /app && npm ci --no-audit --no-fund && $1"
}

case "${1:-help}" in
  config)
    compose config --quiet
    echo "ok: the test stack configuration is valid (project ${PROJECT})"
    ;;
  build)
    compose build
    ;;
  up)
    compose up -d --build
    wait_for_site
    compose ps
    ;;
  health)
    wait_for_site
    compose ps
    ;;
  smoke)
    wait_for_site
    compose run --rm --no-deps --entrypoint node setup scripts/smoke.ts --base http://web:3000
    # The MCP client is a dev dependency, so the check runs in a Node container on this stack's network.
    docker run --rm --network "${PROJECT}_default" \
      -v "$PWD:/app" -v aihot-test-node_modules:/app/node_modules -w /app "$NODE_IMAGE" \
      bash -c "test -d node_modules/@modelcontextprotocol || npm ci --no-audit --no-fund >/dev/null 2>&1; node scripts/mcp-check.ts http://web:3000/api/mcp"
    ;;
  test)
    compose up -d --wait db
    run_in_node "npm run typecheck && npm run build -w @aihot/web && npm test && npm run test:standalone"
    ;;
  test-web)
    run_in_node "npx playwright install --with-deps chromium webkit && npm run build -w @aihot/web && npm run test:web"
    ;;
  logs)
    shift || true
    compose logs --tail 100 "$@"
    ;;
  stop)
    compose stop
    ;;
  down)
    compose down --remove-orphans
    ;;
  help|*)
    cat <<EOF
Usage: scripts/test-stack.sh <command>

  config     check the merged compose configuration (no containers started)
  build      build the test image
  up         build if needed, start the stack, wait until the site answers
  health     wait for the site and list the containers
  smoke      run the smoke check and the MCP check against the running stack
  test       backend typecheck, backend tests and standalone tests (uses this stack's PostgreSQL)
  test-web   browser tests (installs Playwright browsers in the container)
  logs [svc] show recent logs
  stop       stop containers; volumes are kept
  down       remove containers and the project network; volumes are kept

Site: http://127.0.0.1:${WEB_PORT}   PostgreSQL: 127.0.0.1:${DB_PORT} (database aihot, test runs use aihot_test)
EOF
    ;;
esac
