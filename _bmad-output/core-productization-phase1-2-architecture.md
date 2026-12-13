# AIHOT Core Productization & LabourLens — Phase 1 Audit & Phase 2 Architecture

**Date:** 2026-12-13  
**Branch:** `bmad/core-productization-labourlens` (from `origin/test-server` `6ad906b312ab6fbf5d4243d7b2a4725638d5e0e1`)  
**Target Project:** `LabourLens` (`labourlens.artanovskaya.com`)

---

## Phase 1: Discovery & Audit Map (Directions A–E)

### Direction A — Core vs. Project Separation
- **Existing boundary:** `apps/`, `packages/`, `database/`, `scripts/` form Core; `site/` (`@aihot/site`) and `industry/` (`@aihot/industry`) form the Project layer.
- **Core hardcodes blocking multi-site productization:**
  - `Asia/Shanghai` hardcoded in `packages/contracts/src/time.ts:1,53`, `apps/worker/src/schedules.ts:1`, `packages/backend/src/modules.ts:18`, `packages/backend/src/editorial/analyze.ts:97`.
  - `zh-CN` hardcoded in `apps/web/app/entry.server.tsx:63`, `apps/web/app/routes/item.tsx:528`, `apps/web/app/routes/topic.tsx:167,171,177,209`, `apps/web/app/routes/stories.tsx:55,59,174,186`, `apps/web/app/features/admin/format.ts:28,35`, `packages/backend/src/publication/feeds.ts:114`, `packages/backend/src/lib/http-fetch.ts:268`.
  - `docker-compose.yml` has `aihot` defaults, but per **Direction E** and hard boundary #4, `docker-compose.yml` will **not** be modified without proven necessity.

### Direction B — Localization (EN / RU / ZH)
- **Admin stuck in Chinese:** `apps/web/app/features/admin/area.tsx:6-12` wraps all admin routes in `<UiLocalePin locale="zh">`. There are `0` `useT()` calls in `apps/web/app/routes/admin/` and `apps/web/app/features/admin/`, and no `UiLanguageSwitch` in the admin shell.
- **Public UI:** EN/ZH covered via `useT()` (205 call-sites across 73 files). RU has 19 keys in `packages/contracts/src/ui-ru.ts` with `RU_REVIEW_STATUS = "pending-human-review"` (untranslated keys fall back to EN).
- **Independence:** UI locale (`localStorage["aihot-ui-locale"]`) is strictly isolated from content locale (`/en/…`), data collection, LLM calls, embeddings, and DB writes (enforced by `tests/ui-locale-call-sites.test.ts`).

### Direction C — Branding Audit
- **Keep (Technical IDs):** `@aihot/*` workspace/package names, `AIHOT_RELEASE`, `AIHOT_ENVIRONMENT`, `AIHOT_DATA_DIR`, `AIHOT_CREDENTIALS_DIR`, `aihot-ui-locale`, `aihot-font`, `pgboss` (`aihot-jobs`), `x-aihot-*` headers, `links.aihot` API key.
- **Replace / Configure (User-facing):**
  - `site/site.ts` (`MyHOT`, `AIHOT`, `aihot.news`, `MyHOTBot/1.0`, `myhot`).
  - `site/changelog.json` (mentions `AIHOT 开源框架`).
  - `site/brand/*` (`favicon.ico`, `icon*.png`, `logo.svg`, `nameplates/*.svg`).
  - `apps/web/app/routes/more.tsx:139` & `apps/web/app/components/shell/Sidebar.tsx:155` (`Powered by ${SITE.poweredBy.name}`).
  - 15 admin routes hardcoding `${SITE.name} 后台` / `"后台"`.

### Direction D — QA & Test Infrastructure
- **Unlinked tests:** 56 `*.standalone.test.ts` files (`npm run test:standalone`) and `npm run test:i18n` are not wired into `.github/workflows/check.yml`.
- **Browser blind spots:** All `apps/web/tests/` browser tests use `fakeApi()` mocks; `375px` and `768px` viewports are untested; authenticated `/admin` routes have no Playwright coverage; no horizontal-overflow (`scrollWidth <= innerWidth`) or branding assertions exist.

### Direction E — Independent Technical Audit
- **Avoid over-engineering:** Do **not** build a new `sites/<project>/` config-pack loader/CLI—use the existing `site/` + `industry/` workspaces.
- **Keep `RU_REVIEW_STATUS = "pending-human-review"`** intact (do not mark RU as release-approved).
- **Keep `docker-compose.yml` untouched.**
- **Keep tests behavioral:** Assert visible DOM text, `lang`/`title`/`og:locale` attributes, and `document.documentElement.scrollWidth <= window.innerWidth` instead of CSS class names or internal constants.

---

## Phase 2: Architecture Decisions & Execution Plan

1. **Core / Project Model:**
   - Extend `SITE` in `site/site.ts` and `packages/contracts/src/site-config.ts` with `timezone: string` (default `"Asia/Shanghai"`).
   - Replace hardcoded `"Asia/Shanghai"` and `"zh-CN"` in Core (`time.ts`, `schedules.ts`, `analyze.ts`, `entry.server.tsx`, `topic.tsx`, `stories.tsx`, `admin/format.ts`, `feeds.ts`) with `SITE.timezone` / `SITE.locale`.
2. **LabourLens Branding & Config (`labourlens.artanovskaya.com`):**
   - Configure `site/site.ts`, `site/changelog.json`, and `site/brand/*` for **LabourLens** (`poweredBy: null` or Artanovskaya, `crawlerName: "LabourLensBot/1.0"`, `mcpPrefix: "labourlens"`).
3. **Admin & Public Localization + Responsive Fix:**
   - Remove `<UiLocalePin locale="zh">` from `apps/web/app/features/admin/area.tsx`, add `UiLanguageSwitch` to admin header, and route admin strings + `"后台"` through `useT()`.
   - Fix `Appearance / More` responsive layout across `375px`, `390px`, `768px`, `1280px`, `1440px`.
4. **Versioning (`AIHOT_RELEASE` + commit SHA):**
   - Expose `AIHOT_RELEASE` and git commit SHA in the admin footer/header and `/api/health` (or health endpoint).
5. **QA & Quality Gates (Phase 3 before Phase 4):**
   - Wire `npm run test:standalone` and `npm run test:i18n` into `.github/workflows/check.yml`.
   - Add `playwright.config.ts` with `375x812`, `768x1024`, `1280x800`, `1440x900` viewports, horizontal-overflow checks, and 1–2 real-API `/admin` + branding smoke tests.
