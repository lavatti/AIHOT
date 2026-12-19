# Stage 3.6 — Operational Completeness & Real AI-Agent Runtime Validation

- **Repository:** `https://github.com/lavatti/AIHOT`
- **Branch:** `test-server`
- **Baseline Commit:** `2c755c4dce002caf508ef2c8383187f9e0e96d0c`
- **Worktree:** `AIHOT-productization`
- **Validation Date:** 2026-12-14
- **Automated Entry Point:** `node scripts/stage36-validate.mjs`

---

## 1. Full Runtime Topology

The complete isolated Admin MSP stack consists of:
1. **PostgreSQL 17** (`postgres:17-alpine` container `aihot-stage36-pg` + persistent volume `aihot-stage36-pgdata` on `127.0.0.1:25699`).
2. **API & Admin MCP** (`node apps/api/src/main.ts` on `127.0.0.1:23101`).
3. **Web & Admin UI** (`npm run build -w @aihot/web` + `node apps/web/server.ts` on `127.0.0.1:23100`).
4. **Background Worker** (`node apps/worker/src/main.ts`, `pg-boss` queues, 14 cron schedules, `heartbeat.worker`).
5. **Admin MCP Transports:** Streamable HTTP (`POST /api/admin/mcp`) and `stdio` bridge (`scripts/admin-mcp-bridge.ts`).

---

## 2. Reproducible Installation & Execution Command

```bash
cd AIHOT-productization
npm run build -w @aihot/web
node scripts/stage36-validate.mjs
```

`scripts/stage36-validate.mjs` provisions PostgreSQL 17 with a persistent volume, applies all 166 migrations from an empty database, boots API + Web + Worker with ephemeral random credentials, executes Phase A/B/D/E checks, collects process logs in `/tmp/aihot-stage36-logs/`, and tears down all test containers/volumes/files cleanly.

---

## 3. Phase A — API / Web / Worker Startup & Health Results

| Check | Status | Evidence |
|---|---|---|
| Clean PG17 + migrations (`0001`–`0298`) from empty DB | **PASS** | `166 migration(s) applied` |
| API & Web startup and health checks | **PASS** | `API /api/health -> 200`, `Web /admin/login -> 200` |
| Worker startup & log confirmation | **PASS** | `{"level":"info","svc":"worker","msg":"worker started"}` |
| Graceful full-stack shutdown (`Worker -> Web -> API`) | **PASS** | Clean `SIGTERM` exit (`0`) |

---

## 4. Phase B — pg-boss Queue, Scheduler & Heartbeat Results

| Check | Status | Evidence |
|---|---|---|
| Fresh-DB `runsOverview` fallback before Worker/`pgboss` init | **PASS** | `GET /api/admin/runs -> 200`, `queues: []` |
| `pgboss` schema and tables initialized by Worker | **PASS** | `12` tables in `pgboss` schema (`job`, `schedule`, etc.) |
| Scheduled task registration | **PASS** | `14` schedules in `pgboss.schedule` (`cron.content.sweep`, `cron.content.translate`, `cron.feedback.forward`, etc.) |
| Heartbeat reporting (`settings.heartbeat.*`) | **PASS** | `heartbeat.api:23101` and `heartbeat.worker` recorded |
| Safe test job execution & persisted result | **PASS** | `stage36-safe-test` job `fd28c6a2-...` → `state = completed` |
| Controlled failing job retry & failure recording | **PASS** | `stage36-fail-test` job `57086539-...` → `retry_count = 1`, `state = failed` |
| Worker restart & recovery of pending job | **PASS** | `stage36-recovery-test` job `5418674a-...` picked up after Worker restart → `completed` |
| Admin `/api/admin/runs` reflects live Worker & queue state | **PASS** | `processes` shows `worker` (`alive: true`); `failedJobs` lists `stage36-fail-test` |
| Missing/stale Worker detection | **PASS** | After Worker stop + stale timestamp, `/api/admin/runs` reports `alive: false` |

---

## 5. Phase C — Actual AI-Agent Runtime vs MCP SDK Client Validation

| Category | Runtime / Transport | Status | Evidence / Blocker |
|---|---|---|---|
| **MCP SDK Client (Protocol Validation)** | `@modelcontextprotocol/client` (`StreamableHTTPClientTransport` & `StdioClientTransport` via `scripts/admin-mcp-bridge.ts`) | **PASS** | Verified in Stage 3 & Stage 3.5 (`stage3-agent-validation.test.ts` 4/4, `stage35-validate.mjs` 35/35) |
| **Live LLM-Driven AI-Agent Runtime Turn** | `codex-cli 0.172.0` (`--oss --local-provider ollama`, `qwen2.5:7b-instruct` in disposable `ollama/ollama:latest` with `s2_ollama` `:ro`, `ctx=16384`) | **PASS** | Closed in `stage-3-6-phase-c-agent-runtime-validation.md` (`node scripts/stage36-phase-c-agent.mjs`, `13/13 PASS` across Streamable HTTP & `stdio` bridge) and hardened in `E-S3.6-H` (`F1–F5` + `50/50` PG17). |

---

## 6. Phase D — Backup & Restore Results

| Check | Status | Evidence |
|---|---|---|
| `pg_dump -Fc` backup of representative state | **PASS** | `/tmp/aihot-stage36-backup.dump` (`176,864` bytes) containing source, service token, approval, and audit rows |
| `pg_restore` into separate empty DB (`aihot_stage36_restored`) | **PASS** | `166` migrations, source (`enabled=false`), token, approval, and `audit_log` rows verified |
| Full API + Web + Worker startup against restored DB | **PASS** | `/api/health -> 200`, `/api/admin/overview -> 200`, `worker started` |

---

## 7. Phase E — Security & Isolation with Full Stack Running

| Control | Status | Evidence |
|---|---|---|
| L0 / L1 / L2 / L3 permissions | **PASS** | Verified via `admin-msp.test.ts`, `stage3-agent-validation.test.ts`, and `stage36-validate.mjs` |
| Agent REST bypass & CSRF | **PASS** | Bearer token on `/api/admin/tokens -> 401`; missing CSRF -> `403` |
| Token revocation, approval replay/tamper, concurrent approval race | **PASS** | Immediate `401` on revoke; replay/tamper rejected; `Promise.all` allows 1 execution |
| Audit immutability & secret redaction | **PASS** | Non-owner `UPDATE/DELETE/TRUNCATE` on `audit_log` → `42501` (`NEG-06`); `redactSecrets` masks tokens/passwords/webhooks |
| Public `/api/mcp` isolation & Worker boundary | **PASS** | `/api/mcp` exposes zero admin tools; Worker exposes no HTTP/Admin bypass |

---

## 8. Defects Found & Fixed

No new code defects were uncovered in the MSP backend/API/Web/Worker during Stage 3.6; all 17 checks in `scripts/stage36-validate.mjs` passed cleanly after aligning the test script with the repository's `settings.heartbeat.*` storage schema (`packages/backend/src/operations/heartbeat.ts`).

---

## 9. Regression Commands & Results

- `node scripts/stage36-validate.mjs` — **PASS** (`17/17`)
- `node scripts/check-migrations.ts` — **PASS**
- `npm run typecheck` — **PASS** (all 7 workspaces)
- `npm run test:i18n` — **PASS** (`13/13`)
- `npm run test:standalone` — **PASS** (`416` pass, `0` fail, `6` skipped)
- `tests/architecture.test.ts` — **PASS** (`4/4`)
- `npm run build -w @aihot/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts` — **PASS** (`4/4`)
- PostgreSQL 17 integration suite (`admin-msp.test.ts`, `stage3-agent-validation.test.ts`, `admin-ops.test.ts`, `admin-corrections.test.ts`, `admin-session-migration.test.ts`, `admin-session-revocation.test.ts`, `private-routes.test.ts`) — **PASS** (`39/39`)

---

## 10. Remaining Limitations

- **Live LLM-Driven Agent Turn (Phase C):** **PASS** — closed via `scripts/stage36-phase-c-agent.mjs` (`codex-cli 0.172.0` + `qwen2.5:7b-instruct` in disposable `ollama/ollama:latest` mounting `s2_ollama` `:ro`, `ctx=16384`, `13/13 PASS`; ~38m on CPU+4GB-VRAM hardware). See [stage-3-6-phase-c-agent-runtime-validation.md](./stage-3-6-phase-c-agent-runtime-validation.md).
- **CI:** GitHub Actions auto-triggers on `test-server` remain intentionally disabled per `AGENTS.md` §1 (free-tier protection); all checks are verified locally on Node 22 + PostgreSQL 17.
