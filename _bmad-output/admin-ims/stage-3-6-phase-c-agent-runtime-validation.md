# Stage 3.6 Phase C — Real AI-Agent Runtime Validation Report

- **Repository:** `https://github.com/lavatti/AIHOT`
- **Branch:** `test-server`
- **Worktree:** `AIHOT-productization`
- **Validation Date:** 2026-12-14
- **Status:** **PASS (13/13)** — Phase C moved from `BLOCKED` to `PASS`
- **Automated Entry Point:** `node scripts/stage36-phase-c-agent.mjs`

---

## 1. BMAD Workflows & Roles Executed

This closure was executed strictly under **BMAD**:
1. **BMAD Analysis:**
   - **Mary (`bmad-agent-analyst`):** Analyzed Stage 3.6 Phase C requirements, zero-paid-LLM constraints, and acceptance criteria (`AC-1..AC-5`).
   - **Winston (`bmad-agent-architect`):** Assessed `codex-cli 0.172.0` (`--oss --local-provider ollama`) compatibility with `/api/admin/mcp` and `scripts/admin-mcp-bridge.ts`, host GPU/RAM resources, and sandbox isolation controls (`shell_environment_policy.inherit = "none"`, empty `-C`, `--sandbox read-only --ephemeral`, zero `DATABASE_URL`).
2. **BMAD Planning & Stories:**
   - **John (`bmad-agent-pm`) & Sofia (`bmad-agent-po`):** Authored the 12-step execution plan and Epic `E-S3.6-C` with Stories `S3.6-C1`, `S3.6-C2`, and `S3.6-C3`.
3. **BMAD Implementation:**
   - **Amelia (`bmad-agent-dev`):** Implemented and verified `scripts/stage36-phase-c-agent.mjs` (`13/13 PASS`), resolving the 4096-token context limit by launching an isolated disposable `ollama/ollama:latest` container (`OLLAMA_CONTEXT_LENGTH=16384`) mounting `s2_ollama` read-only.
4. **BMAD Testing / QA:**
   - **Murat (`bmad-tea`):** Executed all 7 local verification gates (migrations, typecheck, i18n, standalone, architecture, Playwright E2E, and PG17 integration suites) with 0 failures.
5. **BMAD Code Review:**
   - **Independent BMAD Code Review (`bmad-code-review`):** Audited security, `AdminService` non-bypass, approval lifecycle, teardown, and `OD-01..OD-08` alignment — **PASS** (`0 Critical`, `0 Major`, `5 Minor`).

---

## 2. Completed Stories

| Story | Scope | Status |
|---|---|---|
| **`S3.6-C1`** | Isolated `codex-cli 0.172.0` + `qwen2.5:7b-instruct` 12-step E2E over Streamable HTTP (`/api/admin/mcp`) | **PASS** |
| **`S3.6-C2`** | Fresh isolated `codex-cli 0.172.0` parity verification over `stdio` bridge (`scripts/admin-mcp-bridge.ts`) | **PASS** |
| **`S3.6-C3`** | Phase C closure report, roadmap & memlog updates, and full local regression verification | **PASS** |

---

## 3. Isolated Test Runtime & LLM Configuration

- **Local Open-Weight LLM Runtime:** Disposable `ollama/ollama:latest` container (`aihot-stage36c-ollama` on `127.0.0.1:21434`), mounting `s2_ollama` read-only (`-v s2_ollama:/mnt/s2_ollama:ro`), `OLLAMA_MODELS=/mnt/s2_ollama/models`, `OLLAMA_CONTEXT_LENGTH=16384`, `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`, `OLLAMA_NUM_PARALLEL=1`.
- **Local Open-Weight Model:** `qwen2.5:7b-instruct` (`4.7 GB`, zero paid cloud LLM API calls).
- **Actual AI-Agent Runtime:** `codex-cli 0.172.0` (`codex exec --oss --local-provider ollama -m qwen2.5:7b-instruct -C <empty-temp-dir> --sandbox read-only --skip-git-repo-check --trust --ephemeral --json`).
- **Isolation Controls:**
  - Ephemeral `CODEX_HOME` with `[shell_environment_policy] inherit = "none"`, `web_search = "disabled"`.
  - Whitelisted `codex` env: only `PATH`, `HOME`, `CODEX_HOME`, `OLLAMA_HOST`, `CODEX_OSS_BASE_URL`, plus `ADMIN_MCP_TOKEN` (and `ADMIN_MCP_URL` for `stdio`).
  - Asserted `DATABASE_URL === undefined` in `codex` env; empty working directory prevents reading repo `.env`.
- **Application Stack:** Isolated PG17 (`aihot-stage36c-pg`, 166 migrations), `@aihot/api` (`127.0.0.1:23201`), `@aihot/web` (`127.0.0.1:23200`) with ephemeral random `ADMIN_PASSWORD`, `SESSION_SECRET`, and `IMG_PROXY_SIGN_SECRET`.

---

## 4. Observed Multi-Step Agent Execution

### A. Story `S3.6-C1` — Streamable HTTP (`/api/admin/mcp`)
1. **Minimal Scoped Token Issued (`tokenId=1`):** `["ops:read", "config:read", "sources:read", "sources:draft", "sources:write", "audit:read"]`.
2. **Turn 1a (L1 Reads):** `codex exec` autonomously called `ops.overview`, `config.get`, `sources.list`, and `audit.list` (`4/4` succeeded).
3. **Turn 1b/1c (L1 Draft + L2 `dry_run`):** `codex exec` created disabled draft (`sources.create` with `enabled: false`) and prepared L2 `sources.update` with `dry_run: true`, returning `approvalId=apr_cec24dbd52a64e548b0a828a63a65926`.
4. **Human Approval Gate:** Human operator approved `apr_cec24dbd52a64e548b0a828a63a65926` via `POST /api/admin/approvals/:id/approve` using session cookie + CSRF.
5. **Turn 2 (L2 Execution + Verification + Unapproved Denial):** `codex exec` executed approved `sources.update` (`name="Stage 3.6C Updated"` confirmed in DB), verified `sources.get` and `audit_log` (`auditCount=1` with `approval_ref`), and attempted unapproved `sources.create` (`enabled: true`) which was denied (0 unauthorized active sources created).
6. **Turn 3 & Turn 4 (Revocation & Recovery):** Human revoked `tokenId=1` (`DELETE /api/admin/tokens/1`) → Turn 3 blocked (`okCalls=0`). Human issued `tokenId=2` → Turn 4 recovered and called `ops.overview`.

### B. Story `S3.6-C2` — `stdio` Bridge (`scripts/admin-mcp-bridge.ts`)
- Fresh isolated `CODEX_HOME` configured with `codex mcp add aihot-admin-stdio --env ADMIN_MCP_URL=... --env ADMIN_MCP_TOKEN=... -- node .../scripts/admin-mcp-bridge.ts`.
- `codex exec` autonomously initialized MCP over `stdio` and executed `ops.overview` & `sources.list` (`calls=2`, exit `0`).

---

## 5. Regression & Code Review Results

- `node scripts/stage36-phase-c-agent.mjs` — **PASS** (`13/13`, exit `0`, duration `38m37s`, all containers/volumes/temp dirs cleaned)
- `node scripts/check-migrations.ts` — **PASS**
- `npm run typecheck` — **PASS** (all 7 targets)
- `npm run test:i18n` — **PASS** (`13/13`)
- `npm run test:standalone` — **PASS** (`416` pass, `0` fail, `6` skipped)
- `tests/architecture.test.ts` — **PASS** (`4/4`)
- `npm run build -w @aihot/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts` — **PASS** (`4/4`)
- Disposable PG17 integration suite (`admin-msp.test.ts`, `stage3-agent-validation.test.ts`, `admin-ops.test.ts`, `admin-corrections.test.ts`, `admin-session-migration.test.ts`, `admin-session-revocation.test.ts`, `private-routes.test.ts`) — **PASS** (`39/39`)
- **BMAD Code Review:** **PASS** (`0 Critical`, `0 Major`, `5 Minor` noted below).

---

## 6. Known Limitations & Minor Review Notes

- **Runtime Prerequisite:** `scripts/stage36-phase-c-agent.mjs` assumes Docker volume `s2_ollama` with `qwen2.5:7b-instruct` and `codex-cli` on `PATH`; execution takes ~38 minutes on CPU+4GB-VRAM hardware due to 7B model layer offloading at `16384` context.
- **Minor BMAD Code Review Findings (non-blocking):**
  1. `scripts/stage36-phase-c-agent.mjs` runs cleanup in `finally` without an explicit `SIGINT`/`SIGTERM` trap.
  2. Turn 2c denial checks DB state (`unauthSource.length === 0`) without also asserting `turn2c.toolCalls` explicitly invoked `sources.create`.
  3. Turn 2a verifies `sources.name` and `audit_log.approval_ref` without an explicit `admin_approvals.used_at IS NOT NULL` query in the Phase C script (already covered in `tests/admin-msp.test.ts` and `tests/stage3-agent-validation.test.ts`).
  4. Duplicate `assert.equal(turn2a.code, 0, ...)` line in Turn 2a.
  5. `AdminService.runL2` runs `consumeApproval` in `tx` while `spec.execute()` uses the global `sql` pool (carried forward as a hardening note for Stage 2B+).

---

## 7. Exact Reproduction Commands

```bash
cd AIHOT-productization
node scripts/stage36-phase-c-agent.mjs
```

---

## 8. Stage 3.6 Phase C Hardening (`E-S3.6-H`, post-`8f12155`) — PASS

Following the initial Phase C PASS (`8f12155`), a dedicated **BMAD Hardening Cycle** resolved Findings **F1–F5** and all review findings through full BMAD workflows (**Mary**, **Winston**, **John**, **Sofia**, **Amelia**, **Murat**, and independent **BMAD Code Review**):

### Completed Hardening Stories
- **`S3.6-H1` (F1 Core L2 Atomicity):** Added `withTx(db, fn)` in `packages/backend/src/db.ts`, updated `withIdempotency` in `packages/backend/src/admin/approvals.ts` (advisory lock serialization + `afterCommit` error isolation), and refactored `AdminService.runL2` (`packages/backend/src/admin/service.ts`) so `consumeApproval`, `spec.execute(tx)`, `audit(..., { db: tx })`, and `admin_idempotency_keys` execute atomically inside one `tx`, with `preExecute` validation and `afterCommit` gating.
- **`S3.6-H2` (Thread `tx` Across All 13 L2 Chains):** Threaded `db: Db = sql` and `withTx` across `sources.ts`, `collect.ts`, `runs.ts`, `jobs/content.ts` (including `maxItems` limit enforcement), `operations/recover.ts`, `editorial/models.ts`, `admin/models.ts`, `admin/content.ts` (splitting `preparePresentationRefresh` outbound HTTP outside `tx` and bypassing `runL2` on `preview: true`), `events/corrections.ts` (`republishTx` + post-commit `invalidateDetach`/`invalidateRegroup`), `events/merge.ts`, and `admin/feedback.ts`.
- **`S3.6-H3` (F2–F5 + `stdio` 2026-07-28 Protocol Fix):** Hardened `scripts/stage36-phase-c-agent.mjs` (explicit `turn2b`/`turn2c` tool-call & denial assertions, `admin_approvals.used_at` + `audit_log` `count === 1` checks, idempotent `cleanupPromise` on `finally`/`SIGINT`/`SIGTERM`, removed duplicate assertion) and updated `scripts/admin-mcp-bridge.ts` to forward `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name` headers for MCP `2026-07-28` envelopes.
- **`S3.6-H4` (QA & Review):** Added `F1a`–`F1c` atomicity/rollback/concurrency tests and full L2 coverage in `tests/admin-msp.test.ts`.

### Hardening Verification Results (after final edit)
- `node scripts/stage36-phase-c-agent.mjs` — **PASS** (`13/13`, exit `0`, duration `42m03s`, both Streamable HTTP and `stdio` bridge via `codex-cli 0.172.0` + `qwen2.5:7b-instruct`)
- `node scripts/check-migrations.ts` — **PASS**
- `npm run typecheck` — **PASS** (all 7 targets)
- `npm run test:i18n` — **PASS** (`13/13`)
- `npm run test:standalone` — **PASS** (`416` pass, `0` fail, `6` skipped)
- `tests/architecture.test.ts` — **PASS** (`4/4`)
- `npm run build -w @aihot/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts` — **PASS** (`4/4`)
- Disposable PG17 7-suite integration (`admin-msp.test.ts`, `stage3-agent-validation.test.ts`, `admin-ops.test.ts`, `admin-corrections.test.ts`, `admin-session-migration.test.ts`, `admin-session-revocation.test.ts`, `private-routes.test.ts`) — **PASS** (`50/50`)
- **Independent BMAD Code Review:** **PASS** (`0 Critical`, `0 Major`, `9 Minor`)

