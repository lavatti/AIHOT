# AIHOT / LabourLens — Localization QA & Acceptance Report

**Status:** `RU_REVIEW_STATUS = "technically-validated"`
- Technical validation and Lingo.dev automated QA are **complete**.
- Independent human linguistic editorial review is **pending** (`tests/i18n.test.ts` release gate remains a visible `TODO` until a human reviewer verifies the copy and records `"owner-approved"`).

---

## 1. Technical Coverage (Static Catalog & Code Audit)
- **AST Collector (`scripts/i18n-collect.mjs`):** **993** unique static `t/tc/L/tr(zh, en)` pairs across `apps/web/app`, `site`, `industry`, and `packages/contracts/src`.
- **Runtime Dictionary (`RU_ALL` in `packages/contracts/src/locales/ru-all.ts`):** **993 / 993** keys covered (`ruMissing: 0`, `0` conflicting duplicates).
- **Hardcoded CJK Elimination:** `admin-hardcoded: 670 → 0`; `public: 20` verified technical data constants (`zh("项")`, `zh("版本")`, `"中文"` endonym, numerals).
- **Dynamic & Fragment Calls:** **275** dynamic `t()` calls classified in [`_bmad-output/i18n-dynamic-review.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-dynamic-review.csv); **61** JSX fragment calls detected.
- **Technical Exclusions:** **10** non-translatable utility keys documented in [`_bmad-output/i18n-technical-exclusions.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-technical-exclusions.csv).

## 2. Tested UI Scope (What Automated UI Tests Actually Verify)
- **Phase-1 Shell Scope (`UI_SCOPE` in `tests/i18n-check.ts`):** Validates **13** shell/control files against `RU_UI` and `UI_GLOSSARY`.
- **Web UI Locale Suite (`apps/web/tests/ui-locale.test.ts`):** Verifies EN/RU/ZH switching, persistence, zero hydration errors, Cyrillic font stack, and `/admin/login` (**19 passed, 0 failed, 1 known Chromium 149 CDP TODO**).
- **Playwright E2E (`tests/e2e/responsive-i18n-branding.spec.ts`):** Verifies **8** responsive & locale tests covering public homepage/categories, mobile `FilterSheet`, `/admin/login`, and authenticated `/admin/sources` & `/admin/settings` in Russian, plus `Powered by Artanovskaya` and zero leaked Chinese characters on English UI.
- **Note on Scope:** `UI_SCOPE` (13 files) and E2E spot-routes prove shell + primary public/admin flows, while full-app static key completeness across all 993 keys is enforced by `tests/i18n-collect.test.ts` (`ruMissing === 0`, `admin === 0`).

## 3. Automated QA Verification (Lingo.dev MCP + CLI Engine)
- **Verified account:** `ets.info@gmail.com` (Org: `Lavatti` / `org_ZfsMnC0Kl0J546CQWcOv`, Engine: `eng_kCo0SknLDa2L9yiveXZ3`).
- **Glossary synced (`gls_u6KnSClCgBBc8pGWhWx1`):** Added **15** binding LabourLens EN→RU terms via Lingo MCP (`glossaryTerms_createMany`).
- **CLI Engine Run (`i18n.json` + `i18n.lock`):** Executed `npx lingo.dev run --target-locale ru` (`Brand voice`, `Translation memory`, `Glossary`, `Quality assurance` enabled):
  - **983 / 983** user-facing keys processed (`0 failed`, `lingo.dev --frozen` passes)
  - **0** placeholder mismatches (`{n}`, `{time}`, `{model}`, `{id}`, etc.)
  - **0** CJK character leaks
  - **434** exact matches with `RU_ALL`, **549** stylistic/synonym variants recorded in the `Lingo.dev (RU)` column of [`_bmad-output/i18n-review-table.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-review-table.csv)
  - Fixed 2 untranslated labels caught by Lingo.dev (`Email → Электронная почта`, `WeChat MP → Публичный аккаунт WeChat`).

## 4. Remaining Human Linguistic Editorial Review
- **Status in [`_bmad-output/i18n-review-table.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-review-table.csv):**
  - `983` user-facing rows marked **`linguistic-review-required`** (not `linguistically-reviewed`, since automated Lingo.dev QA does not replace human editorial sign-off).
  - `10` utility keys marked **`technical-excluded`**.
- **What remains outside acceptance:**
  1. Human linguistic review of the `983` `linguistic-review-required` rows (comparing `Russian (RU)` vs `Lingo.dev (RU)` where they differ stylistically across 549 entries).
  2. Live runtime verification of every secondary admin sub-route and all `275` dynamic `t()` branches beyond the audited E2E routes.
  3. Final promotion of `RU_REVIEW_STATUS` from `"technically-validated"` to `"owner-approved"` in `packages/contracts/src/ui-ru.ts` once human review is recorded.

## 5. Binding Terminology Glossary (EN → RU)

| English Term | Approved Russian Term | Domain |
|---|---|---|
| Top Picks | Главное | Public / Admin |
| Trending | Тренды | Public |
| Saved | Сохранённое | Public |
| Source | Источник | Public / Admin |
| Daily | Дайджест | Public |
| Heat | Активность | Public |
| Story | История | Public / Admin |
| Hiring | Найм | LabourLens Taxonomy |
| Compensation | Зарплаты | LabourLens Taxonomy |
| Policy | Регулирование | LabourLens Taxonomy |
| Research | Исследования | LabourLens Taxonomy |
| Remote | Удалёнка | LabourLens Taxonomy |
| Skills | Навыки | LabourLens Taxonomy |
| LabourLens / Artanovskaya | *(do not translate)* | Brand |
