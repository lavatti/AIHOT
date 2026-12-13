# AIHOT / LabourLens — Final Localization Coverage Matrix

Generated from `_bmad-output/i18n-collect.json` (AST collector `scripts/i18n-collect.mjs`) after eliminating all admin & public UI hardcodes.

## Summary Metrics

| Metric | Value | Notes |
|---|---:|---|
| Unique static `t/tc/L/tr(zh, en)` pairs | **993** | Extracted across `apps/web/app`, `site`, `industry`, `packages/contracts/src` |
| Russian (`ru`) dictionary coverage (`RU_ALL`) | **993 / 993 (100% static key coverage)** | `ruMissing: 0`; `RU_REVIEW_STATUS = "technically-validated"` (automated QA passed; human linguistic review pending) |
| Non-translatable utility keys | **10** | Punctuation/CSS/locale-id keys (`; `, `.`, `, `, `en-US`, etc.) |
| Dynamic `t(...)` calls | **275** | Template/conditional calls audited in `i18n-collect.json` |
| JSX fragment `t(<>...</>, <>...</>)` calls | **61** | Detected and counted by AST collector |
| Admin hardcoded CJK (`apps/web/app/routes/admin/**`, `features/admin/**`) | **0** | Reduced from **670 → 0** |
| Public hardcoded CJK (`apps/web/app/**` non-admin) | **20** | All 20 are verified technical data constants (`zh("项")`, `zh("版本")`, `"中文"` endonym, Chinese numerals) |
| Ratchet baseline (`tests/i18n-collect-baseline.json`) | **347** | Lowered only as real hardcodes were eliminated (`1017 → 983 → 963 → 347`) |

## Surface Matrix

| Surface | Hardcoded CJK Before | Hardcoded CJK After | Classification |
|---|---:|---:|---|
| Admin UI (`routes/admin/*`, `features/admin/*`, `admin-login.tsx`) | 670 | **0** | 100% localized via `t()` / `L()` / `adminLabels(t)` |
| Public UI (`routes/*`, `features/*`, `components/*`, `lib/*`) | 20 | **20** | 100% technical data keys (`COPY_KEYS`, `"中文"`, weekday/numeral data) |
| Product Taxonomy (`packages/contracts/src/taxonomy.ts`, `Filters.tsx`) | — | **0 UI leaks** | `categoryLabelUi` / `channelLabelUi` bound to `useUiLocale()` + `RU_TAXONOMY` |
| Legal Pages (`site/pages/privacy.md`, `terms.md`) | Chinese templates | **English** | Neutral parser (`COPY_KEYS`) + localized UI labels |
| Site Config (`site/site.ts`) | 33 | 33 | Chinese edition (`zh`) config strings + `ENGLISH` parallel overrides |
| Industry Pack (`industry/taxonomy.ts`, `english.ts`, `selection.ts`) | 258 | 258 | LLM prompt/tag/synonym dictionaries (`zh` classification keys, not UI) |
| Contracts (`packages/contracts/src/*`) | 36 | 36 | Chinese report/time/mention data constants |

## Verification Gates

- `npm run typecheck`: TypeScript across all 7 workspaces (`contracts`, `backend`, `api`, `worker`, `tests`, `modules`, `web`)
- `npm run test:i18n`: `i18n.test.ts` (`UI_SCOPE` = 13 shell files + release-gate `TODO` while `"technically-validated"`) + `i18n-mutation.test.ts` + `i18n-collect.test.ts` (enforces `ruMissing === 0`, `admin === 0`, ratchet `<= 347`)
- `tests/taxonomy-i18n.test.ts`: verifies `en` / `ru` / `zh` category & channel labels and no CJK in `en` / `ru`
- `tests/i18n-mutation-collector.test.ts`: verifies `fillParams` placeholder visibility and AST detection of injected CJK in JSX/attributes
- `npm run test:fast` & `npm run test:e2e`: full fast suite and Playwright responsive/locale browser tests
