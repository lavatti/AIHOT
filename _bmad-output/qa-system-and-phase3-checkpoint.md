# Phase 3 Checkpoint: QA System, Quality Gates & Locale/Timezone Classification

**Date:** 2026-12-13  
**Branch:** `bmad/core-productization-labourlens` (from `origin/test-server` `6ad906b312ab6fbf5d4243d7b2a4725638d5e0e1`)

---

## 1. Why Existing Tests Were Not Running / Missing Bugs
1. **`test:standalone` (56 files, 411 tests) and `test:i18n` (10 tests):** Defined in `package.json` with `tests/standalone.ts` (`DATABASE_URL = "postgres://unreachable@127.0.0.1:1/standalone_test"`), but **never wired into `.github/workflows/check.yml`**.
2. **`test-server` branch excluded from CI:** `.github/workflows/check.yml` only triggered on `main` and `develop`.
3. **Browser blind spots:** `apps/web/tests/` only ran against `fakeApi()` mocks, skipped `375px` and `768px` viewports, had no horizontal-overflow or element-clipping checks, and had no authenticated `/admin` browser coverage.

## 2. Standalone & i18n Test Execution Results
- **`npm run build -w @aihot/web`:** `1.23s` (required by `tests/stories-topics-geo.standalone.test.ts` for `apps/web/build/server/index.js`).
- **`npm run test:standalone`:** `26.04s` — **56 files / 411 tests**: `405 passed`, `0 failed`, `6 skipped`, `0 todo`. Zero DB/external side effects confirmed.
- **`npm run test:i18n`:** `0.69s` — **10 tests**: `9 passed`, `0 failed`, `1 todo` (`RU_REVIEW_STATUS === "pending-human-review"` release gate).
- **`npm run test:e2e` (`playwright.config.ts`):** Configured with `trace: "retain-on-failure"`, `screenshot: "only-on-failure"`, `video: "retain-on-failure"`, covering `375/390/768/1280/1440px` × `en/ru/zh`. Locally blocked on missing `chromium_headless_shell` binary (`npx playwright install chromium`); runs in CI where Playwright browsers are installed.

## 3. Two-Tier Testing Strategy (Free GitHub Actions Aware)
- **Fast Local Mode (`npm run test:fast`):**
  - Runs `npm run typecheck && npm run test:i18n && npm run test:standalone` (no PostgreSQL, no paid LLM calls, ~30s after web build).
- **Full CI (`.github/workflows/check.yml`):**
  - Triggers on `push` and `pull_request` to `main`, `develop`, and **`test-server`**.
  - Runs `test:standalone` + `test:i18n` inside the existing `web` job (after `build -w @aihot/web`) to avoid spinning up an extra runner and conserve free GitHub Actions minutes.
  - Preserves parallel `backend`, `web`, `docker`, and `check` gate jobs.

## 4. Responsibility Matrix & Quality Gates
| Level | Written By | Run By | Blocks Merge? | Artifacts / Storage |
| :--- | :--- | :--- | :--- | :--- |
| `typecheck` + `test:fast` | Feature/Fix Author | Local Dev / Agent | Yes (in CI) | Terminal output |
| `test:standalone` + `test:i18n` | Feature/Fix Author | CI (`web` job) | Yes (`check` gate) | GitHub Actions logs |
| `test:web` + Playwright E2E | QA / Feature Author | CI (`web` job) | Yes (`check` gate) | `test-results/playwright/` (traces/screenshots) |
| `npm test` (DB + smoke) | Backend Author | CI (`backend` job) | Yes (`check` gate) | GitHub Actions logs |
| Independent Review | Separate Subagent | Phase 5 | Yes (before Phase 6) | `_bmad-output/` |

## 5. `SITE.locale` & `SITE.timezone` Classification (No Mass Edits Yet)
| File / Line | Current Hardcode | Classification | Target Config |
| :--- | :--- | :--- | :--- |
| `packages/contracts/src/time.ts:1,53` | `Asia/Shanghai` | **Site Timezone** | `SITE.timezone` |
| `apps/worker/src/schedules.ts:1` | `Asia/Shanghai` | **Site Schedule Timezone** | `SITE.timezone` |
| `packages/backend/src/editorial/analyze.ts:97` | `Asia/Shanghai` | **Site Editorial Timezone** | `SITE.timezone` |
| `apps/web/app/entry.server.tsx:63` | `zh-CN` | **Content / Document Locale** | `SITE.locale` |
| `packages/backend/src/publication/feeds.ts:114` | `zh-CN` | **Content / Feed Locale** | `SITE.locale` |
| `apps/web/app/routes/topic.tsx:167,171,177,209` | `zh-CN` | **Formatting Locale** | `SITE.locale` / UI locale |
| `apps/web/app/routes/stories.tsx:55,59,174,186` | `zh-CN` | **Formatting Locale** | `SITE.locale` / UI locale |
| `apps/web/app/features/admin/format.ts:28,35` | `zh-CN` | **Admin Formatting Locale** | `useUiLocale()` / `SITE.locale` |
| `packages/backend/src/lib/http-fetch.ts:268` | `zh-CN,zh;q=0.9,en;q=0.8` | **Source Fetch Accept-Language** | Source/Content config |
