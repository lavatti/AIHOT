# AIHOT / LabourLens — Human Linguistic Acceptance Package

**Status:** `RU_REVIEW_STATUS = "pending-human-review"` (machine/engineering draft complete; awaiting human linguistic sign-off before setting `"owner-approved"`).

## 1. Deliverables Included
- [`_bmad-output/i18n-review-table.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-review-table.csv) — **993 rows**: `983` `ru-draft` user-facing strings + `10` `technical-excluded` utility keys, with `Context`, `Files`, `Placeholders`, and `Editor Notes`.
- [`_bmad-output/i18n-technical-exclusions.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-technical-exclusions.csv) — **10** non-translatable technical exclusions (CSS classes, punctuation, `/api/v1/agent?lang=en`, `en-US`, `2,000+`).
- [`_bmad-output/i18n-dynamic-review.csv`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-dynamic-review.csv) — **275** dynamic `t()` calls classified by surface and runtime behavior.
- [`_bmad-output/i18n-coverage-matrix.md`](file:///mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT-productization/_bmad-output/i18n-coverage-matrix.md) — Surface-by-surface audit matrix (`admin-hardcoded: 670 → 0`).

## 2. Lingo.dev MCP Capabilities & Limitations
- **Verified account:** `ets.info@gmail.com` (Org: `Lavatti`, Engine: `eng_kCo0SknLDa2L9yiveXZ3`) via `users_me`, `billing_status`, `engines_list`.
- **Available MCP operations:** Account & engine management (`engines_*`, `glossaries_*`, `rulesets_*`, `brandVoices_*`, `measurements_*`, `analytics_*`).
- **Limitation:** The hosted Lingo.dev MCP server does **not** expose a batch repository-file translation tool (bulk translation in Lingo.dev is handled by `@lingo.dev/cli` `push`/`pull` with `LINGO_API_KEY`). Therefore, all 983 Russian UI entries in `RU_ALL` were translated and validated locally with automated placeholder/conflict gates rather than via Lingo MCP batch translation.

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
4. Once approved, update `RU_REVIEW_STATUS` in `packages/contracts/src/ui-ru.ts` from `"pending-human-review"` to `"owner-approved"`.
