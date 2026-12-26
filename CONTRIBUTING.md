# Contributing to LabourLens by Artanovskaya

Thank you for contributing to **LabourLens** (`test-server` branch).

## Scope & Architecture

- **`industry/`** — Labour-market taxonomy, topics, curated sources, prompts, and deterministic selection thresholds.
- **`site/`** — Brand assets (`site/brand/`), copy (`site/site.ts`), model routing (`site/models.ts`), legal pages, and changelog.
- **`modules/`** — Product intelligence modules (`labor-indices`, `country-intelligence`, `industry-intelligence`, `data-api`, `research-reports`).
- **`packages/` & `apps/`** — Core engine, API, worker, and React Router web frontend. Internal `@aihot/*` workspace package names are preserved for low-conflict upstream core engine merges.

## Local Verification Gate (Required Before Pushing)

All checks must pass locally before pushing to `test-server` (never use GitHub Actions as an iterative test loop):

1. **Run the Allure local gate:**
   ```bash
   npm run allure:gate
   ```
   This runs `typecheck`, `test:i18n`, `test:standalone`, architecture invariants (`tests/architecture.test.ts`), and `verify:portainer` with `maxFailures: 0`.
2. **Build the web app and run Playwright E2E:**
   ```bash
   npm run build -w @aihot/web
   cd apps/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts
   ```
3. **Database migrations:** Never modify already-published migrations. Place new changes in a new migration file in `database/migrations/` (or `modules/<name>/migrations/`). From `0055` onward, each migration file must contain a single online-safe statement (`node scripts/check-migrations.ts --base main`).

## Upstream Engine Triage

When syncing core engine updates from `upstream/main` (`KKKKhazix/AIHOT`):
- Review changes with `npm run upstream:triage` and record decisions in `.aihot-upstream-decisions.json`.
- Follow [docs/upstream-and-release-workflow.md](docs/upstream-and-release-workflow.md).
- **Never** merge LabourLens `industry/`, `site/`, `modules/*`, or Admin MSP into `origin/main`.

## Security & Hygiene

- Never commit `.env` files, API keys, admin passwords, OIDC client secrets, cookies, or `.data/`.
- Report vulnerabilities privately following [SECURITY.md](SECURITY.md).
- Code is licensed under the [MIT License](LICENSE); third-party and brand notices are in [NOTICE](NOTICE).
