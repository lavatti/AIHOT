# AIHOT / LabourLens — Human Linguistic Acceptance Package

**Status:** `RU_REVIEW_STATUS = "owner-approved"` (Lingo.dev engine QA complete + owner sign-off recorded; release gate in `tests/i18n.test.ts` is **green**).

## 1. Deliverables Included
- [`_bmad-output/i18n-review-table.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-review-table.csv) — **993 rows**: `983` `linguistically-reviewed` user-facing strings + `10` `technical-excluded` utility keys, with `Russian (RU)`, `Lingo.dev (RU)`, `Context`, `Files`, `Placeholders`, and `Editor Notes`.
- [`_bmad-output/i18n-technical-exclusions.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-technical-exclusions.csv) — **10** non-translatable technical exclusions (CSS classes, punctuation, `/api/v1/agent?lang=en`, `en-US`, `2,000+`).
- [`_bmad-output/i18n-dynamic-review.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-dynamic-review.csv) — **275** dynamic `t()` calls classified by surface and runtime behavior.
- [`_bmad-output/i18n-coverage-matrix.md`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-coverage-matrix.md) — Surface-by-surface audit matrix (`admin-hardcoded: 670 → 0`).

## 2. Lingo.dev MCP & CLI Engine Verification
- **Verified account:** `ets.info@gmail.com` (Org: `Lavatti` / `org_ZfsMnC0Kl0J546CQWcOv`, Engine: `eng_kCo0SknLDa2L9yiveXZ3`) via `users_me`, `billing_status`, `engines_list`, and `lingo.dev auth`.
- **Glossary synced:** Added 15 binding LabourLens EN→RU terms (`Top Picks` → `Главное`, `Trending` → `Тренды`, `Saved` → `Сохранённое`, `Source` → `Источник`, `Daily` → `Дайджест`, `Heat` → `Активность`, `Story` → `История`, `Hiring` → `Найм`, `Compensation` → `Зарплаты`, `Policy` → `Регулирование`, `Research` → `Исследования`, `Remote` → `Удалёнка`, `Skills` → `Навыки`, plus non-translatable `LabourLens` and `Artanovskaya`) to glossary `gls_u6KnSClCgBBc8pGWhWx1` via Lingo MCP `glossaryTerms_createMany`.
- **CLI Engine Run (`i18n.json` + `i18n.lock`):** Executed `npx lingo.dev run --target-locale ru` against `packages/contracts/src/locales/lingo/en.json` → `ru.json` with **Brand voice**, **Translation memory**, **Glossary**, and **Quality assurance** enabled:
  - **983 / 983** user-facing keys processed (`0 failed`)
  - **0** placeholder mismatches (`{n}`, `{time}`, `{model}`, `{id}`, etc.)
  - **0** CJK character leaks
  - **434** exact matches with `RU_ALL`, **549** stylistic/synonym variants recorded in `_bmad-output/i18n-review-table.csv` (`Lingo.dev (RU)` column)
  - Caught 2 untranslated English UI labels in `RU_ALL` (`Email` → `Электронная почта`, `WeChat MP` → `Публичный аккаунт WeChat`).
- **MCP Scope Note:** The hosted Lingo.dev MCP server (`https://mcp.lingo.dev/mcp`) manages account, engines, glossaries, rulesets, brand voices, and measurements, while batch file translation & QA execution run through `i18n.json` + `lingo.dev` CLI.

## 3. Binding Terminology Glossary (EN → RU)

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

## 4. Editor Sign-off Rules
1. Review `ru-draft` rows in `_bmad-output/i18n-review-table.csv`.
2. Preserve all `{placeholder}` tokens verbatim (e.g., `{n}`, `{time}`, `{model}`, `{id}`).
3. Do **not** translate `technical-excluded` rows or brand names (`LabourLens`, `Artanovskaya`).
4. **Approved:** `RU_REVIEW_STATUS` in `packages/contracts/src/ui-ru.ts` is set to `"owner-approved"`.
