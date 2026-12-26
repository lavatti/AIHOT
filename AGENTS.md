# Agent Instructions — LabourLens by Artanovskaya

This repository powers **LabourLens by Artanovskaya** (`test-server` branch), an evidence-backed labour-market intelligence platform built on the AIHOT core engine. Read [README.md](README.md) and [docs/README.md](docs/README.md) before making changes.

## Repository Structure

- **`site/`** — Brand identity, copy (`site.ts`), model routing (`models.ts`), brand icons/OG cards (`brand/`), legal pages (`pages/`), root static files (`public/`), and `changelog.json`.
- **`industry/`** — Labour-market taxonomy (`taxonomy.ts`), topics (`topics.json`), source definitions (`sources.json`), prompts (`prompts/`), and selection thresholds (`selection.ts`).
- **`modules/`** — Product intelligence modules (`labor-indices`, `country-intelligence`, `industry-intelligence`, `data-api`, `research-reports`).
- **`apps/` & `packages/`** — Core backend, API, worker, and React Router web frontend. Internal `@aihot/*` workspace package names are retained for low-conflict upstream engine merges.

## Local Verification & Checks

- Node.js 24 runs TypeScript directly; npm workspaces cover `apps/*`, `packages/*`, `industry`, `site`, and `modules/*`.
- Run the local gate before every push to `test-server`:
  ```bash
  npm run allure:gate
  npm run build -w @aihot/web
  cd apps/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts
  ```
- For full backend/DB suites on Node 22 hosts, use `scripts/verify-local.sh` with a disposable RAM-backed PostgreSQL 17 container (`_test` or `_ci` database suffix).

## Engineering & Safety Rules

- **Frontend/Backend boundary:** `apps/web` only communicates with `apps/api` over HTTP; database access, LLM calls, and secrets stay on the backend.
- **Publication layer:** All public endpoints read through `packages/backend/src/publication/`.
- **No reader-triggered LLM calls:** Page views must never invoke models; model calls run only in worker jobs and pass through `providers/receipts.ts` and budget circuit breakers.
- **Safety valves:** Keep `COLLECT_ENABLED`, `MODEL_CALLS_ENABLED`, `FEISHU_*_ENABLED`, `DINGTALK_CONTENT_PUSH_ENABLED`, `INDEXNOW_SUBMIT_ENABLED`, and `BAIDU_PUSH_ENABLED` disabled in local development and tests. Tests must never hit live external services or production databases.
- **Source attribution:** Keep `site_fulltext` disabled by default (summaries + original links only) unless explicitly authorized by the publisher.
- **Migrations:** Add new migrations in `database/migrations/` (or `modules/<name>/migrations/`) with a new filename; never edit already-published migrations. From `0055` onward, each migration file must contain a single online-safe statement (`node scripts/check-migrations.ts --base main`).
- **Environment parity:** Whenever `.env.example` or `site/*.ts` env vars change, verify `npm run verify:portainer` and `tests/architecture.test.ts`.
- **Secrets & branding:** Never commit `.env`, secrets, or `.data/`. Never use upstream AIHOT branding or logos in reader-facing UI.

## Upstream Sync Workflow

- Follow [docs/upstream-and-release-workflow.md](docs/upstream-and-release-workflow.md) and `.aihot-upstream-decisions.json` (`npm run upstream:triage`).
- **Never** merge LabourLens `industry/`, `site/`, `modules/*`, or Admin MSP into `origin/main`.
