# Local test stack

A test copy of the whole site (web, API, worker, PostgreSQL) on your own machine, kept apart from any installed AIHOT.
It uses the same Dockerfile, services and migrations as `docker-compose.yml`; only the settings differ.

## What is isolated

| | Test stack | Production |
|---|---|---|
| Compose project | `aihot-test` | `aihot` (or the name of the installed project) |
| Image | `aihot-test-app` | `aihot-app` |
| PostgreSQL | service `db` of this stack | its own |
| Volumes | `aihot-test_db`, `aihot-test_data` | their own |
| Network | `aihot-test_default` | their own |
| Settings | `docker-compose.test.env` only; `.env` is never read | `.env` |
| Web port | `127.0.0.1:3100` | `${PORT:-3000}` on all interfaces |
| PostgreSQL port | `127.0.0.1:5433` | not published |

- Collection (`COLLECT_ENABLED`) and model calls (`MODEL_CALLS_ENABLED`) are `false`. Nothing is collected and no LLM or embedding call is made.
- No integration key is set: no Jina, Dajiala, LLM, embedding, Feishu, DingTalk, IndexNow, Baidu or webhook hub. The site has no credentials for them.
- All secrets in `docker-compose.test.env` are throwaway values for this stack. Do not reuse them.
- The stack never reaches a NAS, a production database or a production volume.

## Commands

Run from the repository root. Each command passes the project name, the env file and both compose files, so nothing else is picked up.

```bash
scripts/test-stack.sh config     # check the merged configuration; starts nothing
scripts/test-stack.sh build      # build aihot-test-app
scripts/test-stack.sh up         # build if needed, start, wait until http://127.0.0.1:3100 answers
scripts/test-stack.sh health     # wait for the site and list containers
scripts/test-stack.sh smoke      # smoke check and MCP check against the running stack
scripts/test-stack.sh test       # typecheck, backend tests, standalone tests (uses this stack's PostgreSQL)
scripts/test-stack.sh test-web   # browser tests (Chromium and WebKit)
scripts/test-stack.sh logs api   # recent logs; name a service or leave it out
scripts/test-stack.sh stop       # stop containers; volumes are kept
scripts/test-stack.sh down       # remove containers and the project network; volumes are kept
```

Overrides: `AIHOT_TEST_PORT` (web, default 3100) and `AIHOT_TEST_DB_PORT` (PostgreSQL, default 5433).

## What must not be run

- `docker compose down -v`, `docker volume prune`, `docker system prune`, or any command that removes volumes or other projects' containers. The script never runs them.
- Running `docker compose` on this file without `scripts/test-stack.sh`. A bare `docker compose -f docker-compose.yml -f docker-compose.test.yml` reads `.env` for interpolation and would not apply the test env file to the variables it interpolates.

## Checking the isolation

```bash
docker compose -p aihot-test --env-file docker-compose.test.env -f docker-compose.yml -f docker-compose.test.yml config --format json
```

In the output, `COLLECT_ENABLED` and `MODEL_CALLS_ENABLED` are `"false"` for every service, and the only published ports are `127.0.0.1:3100` (web) and `127.0.0.1:5433` (db).

## Test runs

`test` and `test-web` run in a `node:24-trixie-slim` container on the host network. They install dependencies into the named volume `aihot-test-node_modules`, so the repository stays clean. The backend tests use the database `aihot_test` on this stack's PostgreSQL, which `test` creates if it is missing. It is left in place afterwards; `down` does not remove it.
