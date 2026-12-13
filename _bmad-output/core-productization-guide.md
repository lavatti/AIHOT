# AIHOT Core Productization & Engineering Guide

This guide documents the implemented architecture, branding, localization, QA system, and release procedures for AIHOT Core and configured projects (starting with **LabourLens**).

## 1. Core vs. Project Architecture
- **Core (`apps/`, `packages/`, `database/`, `scripts/`):** Shared engine. Never hardcode site names, domains, or project-specific copy in Core.
- **Project Layer (`site/`, `industry/`, `modules/`):**
  - `site/site.ts`: Site identity (`name`, `subject`, `homeTitle`, `topicsTitle`, `defaultUrl`, `locale`, `timezone`, `mcpPrefix`, `crawlerName`, `poweredBy`, `organization`).
  - `site/brand/`: Logo, favicons, OG assets, nameplates.
  - `site/changelog.json`: Site-specific release notes.
  - `industry/`: Taxonomy, topics, sources, selection thresholds, prompts.

## 2. Creating a New Project on AIHOT
1. Update `site/site.ts` (name, domain, `timezone`, `poweredBy`, `crawlerName`, `mcpPrefix`).
2. Replace `site/brand/*` assets and `site/changelog.json`.
3. Configure `industry/` (`sources.json`, `topics.json`, `taxonomy.ts`, `selection.ts`).
4. Run `npm run test:affected` and `npm run test:fast` to verify branding isolation and types.

## 3. Branding Configuration
- **Technical IDs (Keep):** `@aihot/*` workspace scopes, `AIHOT_RELEASE`, `AIHOT_COMMIT_SHA`, `aihot-ui-locale`, `aihot-font`.
- **User-Facing Strings (Configure in `site/site.ts`):** `SITE.name`, `SITE.poweredBy` (set `null` to hide), `SITE.footerNote`, `SITE.crawlerName`.
- **Automated Guard:** `tests/branding-config.standalone.test.ts` verifies no `MyHOT` or `aihot.news` leaks and proves a second independent project config can be defined without modifying Core.

## 4. Public & Admin Localization (EN / RU / ZH)
- **Public UI:** Driven by `useT()` and `localStorage["aihot-ui-locale"]`, strictly isolated from content locale (`/en/...`), data collection, LLM calls, and DB writes (`tests/ui-locale-call-sites.test.ts`).
- **Admin UI:** `AdminArea` (`apps/web/app/features/admin/area.tsx`) no longer pins Chinese; `apps/web/app/routes/admin/layout.tsx` exposes `UiLanguageSwitch` and `useT()`.
- **Release Gate:** `RU_REVIEW_STATUS` in `packages/contracts/src/ui-ru.ts` remains `"pending-human-review"` until human linguistic approval.

## 5. Two-Tier Testing & Coverage Map
- **Coverage Map:** `tests/coverage-map.json` maps packages/files to affected areas and tests.
- **Fast Local Mode (`npm run test:affected`):** Reads `git diff` against `origin/test-server`, runs `typecheck` + affected suites, and reports what ran and what was skipped (falls back to `npm run test:fast` when unsure).
- **Full Fast Suite (`npm run test:fast`):** `typecheck` + `test:i18n` + `test:standalone` (57 standalone files, no DB required).
- **Browser E2E (`npm run test:e2e`):** `playwright.config.ts` (`trace: "retain-on-failure"`, `screenshot: "only-on-failure"`) covering `375/390/768/1280/1440px` × `en/ru/zh`.
- **Full CI (`.github/workflows/check.yml`):** Triggers on `main`, `develop`, and `test-server` (`backend`, `web` including `standalone` & `i18n`, `docker`, `check`).

## 6. Self-Improvement Loop for Regressions
1. Detect failure in CI or local run.
2. Classify defect (i18n, branding, responsive, API, or Core).
3. Write a behavioral regression test first; verify it fails on the bug.
4. Fix the code and verify the test passes.
5. Register the test/pattern in `tests/coverage-map.json`.

## 7. Release, Version Verification & Rollback
- **Versioning:** `AIHOT_RELEASE` + `AIHOT_COMMIT_SHA` (or `GIT_COMMIT_SHA`) exposed via `/api/health` (`release`, `commit`).
- **Verification:** Check `curl -fsS http://127.0.0.1:3000/api/health` for expected `release` and `commit`.
- **Rollback:** Redeploy the previous known-good image tag / commit SHA and verify `/api/health`.
