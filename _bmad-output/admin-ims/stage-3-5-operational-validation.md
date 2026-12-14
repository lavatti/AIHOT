# Stage 3.5 — Installed Admin MSP Operational Validation Report

- **Repository:** `https://github.com/lavatti/AIHOT`
- **Branch:** `test-server`
- **Baseline Stage 3 Commit:** `02ea03bcda8a484f3fccc7a6453cc5a5f7dec188`
- **Worktree:** `AIHOT-productization`
- **Validation Date:** 2026-12-14
- **Overall Acceptance Status:** **PASS** (35/35 operational checks + full local regression suite)

---

## 1. Environment Architecture & Installation Procedure

The complete Admin MSP was installed and executed in a disposable, isolated local environment completely separated from production and Portainer:

- **PostgreSQL 17:** `postgres:17-alpine` container (`aihot-stage35-pg`) backed by a dedicated persistent Docker volume (`aihot-stage35-pgdata`) on `127.0.0.1:25599` (database `aihot_stage35`).
- **Node.js Runtime:** Node.js v22.22.3.
- **API & Admin MCP Process:** `@aihot/api` (`node apps/api/src/main.ts`) listening on `127.0.0.1:23001`.
- **Web & Admin UI Process:** `@aihot/web` production build (`npm run build -w @aihot/web` + `node apps/web/server.ts`) listening on `127.0.0.1:23000`, proxying `/api/*` to `API_BASE_URL=http://127.0.0.1:23001`.
- **MCP Clients:**
  - `@modelcontextprotocol/client` (`StreamableHTTPClientTransport`) → `http://127.0.0.1:23001/api/admin/mcp`
  - `@modelcontextprotocol/client/stdio` (`StdioClientTransport`) → `node scripts/admin-mcp-bridge.ts`
- **Browser Runtime:** Headless Chromium via Playwright (`1440x900`).
- **Credentials:** Ephemeral random secrets generated per run via `crypto.randomBytes` (`ADMIN_PASSWORD`, `SESSION_SECRET`, `IMG_PROXY_SIGN_SECRET`). Paid LLM/collection/push flags disabled (`MODEL_CALLS_ENABLED=false`, `COLLECT_ENABLED=false`, `SEED_SOURCES=false`).

### Exact Install, Start, Stop, and Restart Commands

```bash
# 1. Persistent test PostgreSQL 17 volume & container
docker volume create aihot-stage35-pgdata
docker run -d --name aihot-stage35-pg -v aihot-stage35-pgdata:/var/lib/postgresql/data \
  -e POSTGRES_USER=aihot -e POSTGRES_PASSWORD=aihot -e POSTGRES_DB=aihot_stage35 \
  -p 127.0.0.1:25599:5432 postgres:17-alpine

# 2. Clean migrations from empty database
DATABASE_URL=postgres://aihot:aihot@127.0.0.1:25599/aihot_stage35 node scripts/migrate.ts

# 3. Build Web & start API + Web
npm run build -w @aihot/web
node apps/api/src/main.ts   # API_PORT=23001 API_HOST=127.0.0.1
node apps/web/server.ts     # WEB_PORT=23000 WEB_HOST=127.0.0.1 API_BASE_URL=http://127.0.0.1:23001

# 4. Restart / Teardown
docker restart aihot-stage35-pg
docker rm -f aihot-stage35-pg && docker volume rm -f aihot-stage35-pgdata
```

---

## 2. Database & Migration Results

| Check | Status | Evidence |
|---|---|---|
| Clean migration from empty DB (`0001`–`0298`) | **PASS** | `166 migration(s) applied`, `schema_migrations` count = `166`, `0298_audit_log_result_idx.sql` present |
| `node scripts/check-migrations.ts` | **PASS** | `migration history and online safety checked` |

---

## 3. Admin UI Browser Acceptance Results (Playwright Chromium)

| Scenario / Section | Route | Status | Evidence |
|---|---|---|---|
| Human operator login | `/admin/login` | **PASS** | Password sign-in → `303` redirect to `/admin`, session cookie issued |
| System Overview | `/admin` | **PASS** | HTTP `200`, health & DB/MCP indicators rendered |
| Service Tokens (list, create, one-time secret, revoke) | `/admin/iam/tokens` | **PASS** | HTTP `200`; created `stage35-ui-agent`, one-time `aihot_adm_*` shown (`data-testid="issued-token-secret"`), DB stored SHA-256 hash only; UI revoke set `revoked_at` |
| Approvals Queue (inspect, approve, reject) | `/admin/approvals` | **PASS** | HTTP `200`; approved `apr_0cb19bc2ab3547d5b5b556da15f66787` (`status=approved` in DB); rejected `apr_5f4e5b1d67d4495fa5036e00e361555f` (`status=rejected` in DB) |
| Audit Viewer | `/admin/audit` | **PASS** | HTTP `200`; displays `sources.update.confirmed` and agent actor |
| Sources & New Source Draft | `/admin/sources`, `/admin/sources/new` | **PASS** | HTTP `200` on both routes |
| Runs & Recovery | `/admin/runs` | **PASS** | HTTP `200` after fixing missing `pgboss` schema handling |
| Models & Budgets | `/admin/models` | **PASS** | HTTP `200` |
| Content Diagnostics | `/admin/content` | **PASS** | HTTP `200` |
| Settings & Notify/Budgets | `/admin/settings` | **PASS** | HTTP `200` |
| Feedback | `/admin/feedback` | **PASS** | HTTP `200` |
| Read-Only Config | `/admin/config` | **PASS** | HTTP `200` |
| CSRF protection | `POST /api/admin/tokens` | **PASS** | Missing `x-csrf-token` rejected with HTTP `403` |
| Human logout | `POST /api/auth/logout` | **PASS** | Subsequent `GET /api/admin/me` returns `401` |
| Console errors & unexpected 5xx | All visited Admin routes | **PASS** | `0` browser console errors, `0` unexpected `5xx` responses |

---

## 4. Admin API & Real MCP Client Integration Results

| Scenario | Status | Evidence |
|---|---|---|
| `@aihot/api` `/api/health` | **PASS** | HTTP `200` |
| Streamable HTTP MCP (`@modelcontextprotocol/client`) | **PASS** | Connected to `/api/admin/mcp`, `tools/list` returned `9` scoped tools, `ops.overview` (`adminMcpEnabled: true`) & `config.get` succeeded |
| `stdio` bridge (`StdioClientTransport` → `scripts/admin-mcp-bridge.ts`) | **PASS** | Connected over `stdin/stdout`, `ops.overview` succeeded |
| L1 disabled source draft (`sources.create`) | **PASS** | Created `stage35-src-1797232012163` with `enabled=false` verified in PostgreSQL |
| L2 workflow (`dry_run` → browser approve → `approval_id` execute) | **PASS** | Source name updated to `"Stage 3.5 Approved Name"` in PostgreSQL |
| L2 rejection workflow (browser reject → agent execute blocked) | **PASS** | Agent received `isError: true`, DB unchanged |
| Connected client revocation | **PASS** | Revoking token in `/admin/iam/tokens` immediately caused `401` on both active HTTP and `stdio` MCP clients |

---

## 5. L0 / L1 / L2 / L3 Security Matrix

| Level / Control | Installed MSP + PG17 Integration Status | Evidence |
|---|---|---|
| **L1** (Read, preview, disabled draft) | **PASS** | `ops.overview`, `config.get`, `sources.create(enabled=false)` succeed; DB `enabled=false` |
| **L2** (`dry_run` → human approval → `approval_id`) | **PASS** | Verified in browser `/admin/approvals` + PG17 (`NEG-03`, `NEG-04`, parallel race, TTL, reject) |
| **L3** (Human-only: budgets, >10 requeue, notify, PII erase) | **PASS** | Blocked for agent (`Stage 3.4` + `NEG-02`), executed by human via session + CSRF |
| **L0** (Token management, `audit_log` mutation, REST bypass) | **PASS** | Bearer token on `/api/admin/tokens` → `401`; non-owner `audit_log` `UPDATE/DELETE/TRUNCATE` → `42501` (`NEG-06`) |
| **CIDR allowlist & Rate limit** | **PASS** | IPv4/IPv6 CIDR matching verified (`403` outside CIDR, `429` >120 req/min) |
| **Secret redaction & Audit fail-closed** | **PASS** | `redactSecrets` masks tokens/passwords/webhooks; rolled-back DB tx leaves no audit (`NEG-06`) |

---

## 6. Operational Resilience & Recovery Results

| Scenario | Status | Evidence |
|---|---|---|
| API process restart (`SIGTERM` → restart) | **PASS** | `/api/health` → `200`, persisted sources/approvals/tokens intact |
| Web process restart (`SIGTERM` → restart) | **PASS** | `/admin/login` → `200` |
| PostgreSQL restart (`docker restart`) with persistent volume | **PASS** | API reconnects automatically, `/api/health` → `200` |
| Temporary DB stop (`docker stop` → fail-closed → `docker start`) | **PASS** | MCP fails closed (`5xx`) while DB is down, recovers to `200` after DB starts |
| Malformed / batch MCP request | **PASS** | Batch JSON-RPC rejected with `400`, API remains healthy |

---

## 7. Defects Found & Fixes Applied in Stage 3.5

1. **`/admin/runs` 503 on fresh DB without worker `pgboss` schema**
   - **Root cause:** `runsOverview()` in `packages/backend/src/admin/runs.ts` queried `pgboss.schedule` and `pgboss.job` unconditionally; on a freshly migrated Admin MSP before `@aihot/worker` runs, `pgboss` schema does not exist yet.
   - **Fix:** Check `to_regclass('pgboss.schedule')` and `to_regclass('pgboss.job')` in `runsOverview()`; return empty `jobs`, `queues`, `failedJobs` arrays when `!hasBoss`.
   - **Verification:** `/admin/runs` returned `200` in Playwright on fresh DB.
2. **Hardcoded test password in `tests/stage3-agent-validation.test.ts`**
   - **Root cause:** `TEST_ADMIN_PASS` used a static string literal.
   - **Fix:** Replaced with `process.env.TEST_ADMIN_PASSWORD || randomBytes(18).toString("hex")`.

---

## 8. Regression Test Commands & Results

- `node scripts/check-migrations.ts` — **PASS**
- `npm run typecheck` — **PASS** (all 7 workspaces)
- `npm run test:i18n` — **PASS** (`13/13`)
- `npm run test:standalone` — **PASS** (`416` pass, `0` fail, `6` skipped)
- `tests/architecture.test.ts` — **PASS** (`4/4`)
- `npm run build -w @aihot/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts` — **PASS** (`4/4`)
- PostgreSQL 17 integration suite (`admin-msp.test.ts`, `stage3-agent-validation.test.ts`, `admin-ops.test.ts`, `admin-corrections.test.ts`, `admin-session-migration.test.ts`, `admin-session-revocation.test.ts`, `private-routes.test.ts`) — **PASS** (`39/39`)
- Isolated Stage 3.5 installed MSP validation (`stage35-validate.mjs`) — **PASS** (`35/35`)

---

## 9. Known Limitations

- **External LLM / Collection / Push Providers:** Intentionally disabled (`MODEL_CALLS_ENABLED=false`, `COLLECT_ENABLED=false`, `FEISHU_CONTENT_PUSH_ENABLED=false`) in the isolated validation environment to prevent paid API calls or external side effects; AI-agent workflows were exercised through real `@modelcontextprotocol/client` (`StreamableHTTPClientTransport` and `StdioClientTransport`) against the live installed API/Web/PG17 stack.
- **Frozen TCP socket (`SIGSTOP` / `docker pause`):** When PostgreSQL is frozen at the kernel level without closing TCP connections, existing pooled sockets wait until OS TCP/driver timeouts; clean DB stop (`ECONNREFUSED`) fails closed immediately with `5xx`.

---

## 10. Final Acceptance Status

**PASS — Accepted.** The installed Admin MSP (`test-server`) operates reliably end-to-end across Web Admin UI, Admin API, Admin MCP (HTTP & `stdio` bridge), and PostgreSQL 17 with persistent storage, enforced L0–L3 authorization, and verified operational recovery.
