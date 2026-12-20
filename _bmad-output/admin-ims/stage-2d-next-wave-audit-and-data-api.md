# BMAD Product & Architecture Audit — Next Development Wave & Epic E2D-4 (Data API Hardening)

**Repository:** `lavatti/AIHOT` (`test-server`)  
**Worktree:** `AIHOT-productization`  
**BMAD Roles Executed:** Mary (Analyst), Winston (Architect), John (PM), Sofia (PO), Amelia (Developer), Murat (TEA/QA), Independent Code Reviewer.

---

## 1. Comparative Matrix (Evidence-Based Audit)

| Direction | Readiness | Business Value | User Value | Dependencies | Risks | Effort |
|---|---|---|---|---|---|---|
| **Data API Hardening & `/admin/data-api`** | **Partial (40%)** — `0310`/`0311`, `/api/data/v1/*`, `service_tokens` exist, but lacked RPM, monthly quota, `data_api_keys` binding, `data:read` scope, and `/admin/data-api` | **High** — turns existing endpoints into a governable, meterable B2B product | **High** (for API consumers & operators) | `service_tokens`, `AdminService`, `audit_log` (all ready) | High security/billing risk if left unthrottled & unscoped | **Medium (1 wave)** |
| **`industry-intelligence` (Wave 2)** | **Missing (5%)** — only `publications`/`stories`/`facts` + 11 RSS feeds | **Medium** — sector signal feeds | **Medium** (media-only until BLS/Eurostat APIs added) | Sector taxonomy + framing as media signals | Tech/US skew & false positives on macro articles | **Medium** |
| **`profession-intelligence` (Wave 2)** | **Missing (0%)** — zero O*NET/ESCO/ISCO registry or salary/job-posting datasets | **Medium-High** (long term) | **Low-Medium now** (sparse RSS mentions per role) | O*NET/ESCO taxonomy + structured job/wage ingestion | High risk of empty/hollow occupation pages | **High** |
| **`research-reports` (Wave 3)** | **Partial Foundation (25%)** — `reports/`, `grounded()`, `story-evidence.ts`, `labor-indices`, `country-intelligence` exist | **High** — executive briefs | **Medium-High** — synthesized cited briefs | Mature `labor-indices`/`country-intelligence` history + `admin_approvals` gate | Hallucination/staleness if `grounded()` weakened | **Medium-High** |
| **`personal-intelligence` (Wave 3)** | **Blocked (0%)** — zero `users`, `profiles`, `tenants`, RBAC | **High** (long-term retention) | **Blocked** without login/profiles | **HARD BLOCKER: Stage 2B** (user auth, RBAC, tenant isolation) | **P0 Security/Privacy blocker** without Stage 2B | **Very High** |

---

## 2. BMAD Decision & Owner Hypothesis Verification

- **Owner Hypothesis:** *Complete Data API Hardening & Management UI first, before expanding analytical modules.*
- **Verdict:** **CONFIRMED.**
  1. `modules/data-api/` previously accepted any active `service_token` regardless of scopes, ignored `rate_limit_rpm` and `monthly_quota`, had no `data_api_keys` binding, no `error_count` recording, and overwrote plan edits in `ensureDataApiPlans()`.
  2. `personal-intelligence` is hard-blocked by Stage 2B; `profession-intelligence` lacks structured occupation/wage data; `industry-intelligence` and `research-reports` are stronger once the B2B API delivery channel is secured and metered.

---

## 3. Epic E2D-4: Data API Hardening, Quota Enforcement & Management UI

### Stories & Acceptance Criteria
- **S2D-4.1 (Schema & Key-Plan Binding):**
  - Migrations `0312_data_api_keys.sql`, `0313_data_api_monthly_idx.sql`, `0314_data_api_keys_plan_idx.sql` pass `scripts/check-migrations.ts`.
  - `"data:read"` scope added to `ALL_ADMIN_SCOPES` and `AGENT_ALLOWED_SCOPES` (`packages/contracts/src/admin.ts`).
  - `ensureDataApiPlans()` uses `ON CONFLICT (slug) DO NOTHING`.
- **S2D-4.2 (Atomic RPM, Monthly Quota, Error Tracking & Self-Service Usage):**
  - `authenticateDataRequest` in `modules/data-api/server.ts` sets `Cache-Control: no-store`, verifies `verifyServiceToken` (`401`), `hasScope(principal, "data:read")` (`403`), active `data_api_keys` binding (`403`), and `allowed_endpoints` (`403`).
  - `checkRpmLimit` enforces per-token 60s sliding window with `X-RateLimit-*` and `429` + `Retry-After`.
  - `consumeDataApiQuota` uses `sql.begin` + `pg_advisory_xact_lock(token_id)` for atomic UTC-month quota enforcement (`429 quota_exceeded` + `Retry-After`).
  - `recordDataApiError` increments `error_count` on handler failure; `GET /api/data/v1/usage` returns consumer usage summary.
- **S2D-4.3 (Admin Service, REST API & `/admin/data-api` UI):**
  - `packages/backend/src/admin/data-api.ts` + `AdminService` (`dataApiOverview`, `createDataApiKey`, `updateDataApiKey`, `updateDataApiPlan`) with L3 human-only guards and `audit_log` entries (`data_api.key_create`, `data_api.key_update`, `data_api.plan_update`).
  - `apps/api/src/routes/admin.ts`: `/api/admin/data-api*` endpoints.
  - `apps/web/app/routes/admin/data-api.tsx` (in `AdminLayout` sidebar) + `RU_ALL` translations in `ru-admin-d.ts` + `ReasonDialog` + one-time secret display.
- **S2D-4.4 (Consumer Docs & QA/Concurrency/E2E Suite):**
  - `modules/data-api/web/developers.tsx` updated with `/api/data/v1/usage` & `429` docs.
  - `modules/data-api/tests/data-api.standalone.test.ts` (3/3), `modules/data-api/tests/data-api.test.ts` (HTTP `401`/`403`/`429`, 10-way concurrent burst against `monthly_quota=3`, RPM=2, pause/plan update), Playwright E2E (9/9 including `/admin/data-api` at 1440px & 375px).

---

## 4. QA & Independent Code Review Results

- `npm run typecheck`: PASS
- `npm run test:i18n`: PASS (13/13)
- `node scripts/check-migrations.ts`: PASS (`0312`–`0314` online-safe)
- `npm run test:standalone`: PASS (434/434, 6 skipped)
- `modules/*/tests/*.test.ts` on PG17: PASS (9/9, including 10-way concurrent quota race)
- `npm run build -w @aihot/web` + Playwright E2E (`admin-workflows.spec.ts` + `responsive-i18n-branding.spec.ts`): PASS (9/9)
- Independent BMAD Code & Security Review: **PASS** (0 CRITICAL, 0 MAJOR).
