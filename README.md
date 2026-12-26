# LabourLens by Artanovskaya

**LabourLens** is an evidence-backed labour-market intelligence platform delivering real-time hiring, layoff, compensation, workforce policy, and industry signals with deterministic scoring and cited research reports.

- **Production / Staging Web:** [career.artanovskaya.com](https://career.artanovskaya.com/)
- **Documentation Portal:** [labourlens.pages.dev](https://labourlens.pages.dev/) ([source](https://github.com/lavatti/AIHOT-labourlens-docs))
- **Active Branch:** `test-server`
- **Upstream Engine Sync:** See [docs/upstream-and-release-workflow.md](docs/upstream-and-release-workflow.md) and `.aihot-upstream-decisions.json`

## Intelligence Modules (`modules/`)

- `modules/labor-indices/` — Deterministic 0–100 rolling market indices (`/indices`)
- `modules/country-intelligence/` — Country- and region-grouped labour signals (`/countries`)
- `modules/industry-intelligence/` — Industry-sector labour intelligence radar (`/industries`)
- `modules/data-api/` — Authenticated B2B JSON Data API with RPM and monthly quotas (`/developers`, `/api/data/v1/*`, `/admin/data-api`)
- `modules/research-reports/` — Grounded weekly research reports with `[C#]` citations, dynamic 1200×630 OG cards, and LinkedIn Share Kit (`/reports`, `/admin/research-reports`)

## Brand Assets (`site/brand/`)

Official Artanovskaya / LabourLens icons and social preview assets are served at the site root from `site/brand/` (configured via `STANDARD_ROOT_ICONS` and `SITE.rootIcons` in `site/site.ts`), including `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-icon.png`, `icon-192.png`, `icon.png`, and `og-card-default.png`.

## Local Verification & Release Gate

Run all checks locally before pushing to `test-server`:

```bash
npm run typecheck
npm run test:i18n
npm run test:standalone
node --test --test-name-pattern="every environment variable|web font sizes|reader-facing web text|static imports" tests/architecture.test.ts
npm run build -w @aihot/web
```

For end-to-end verification and Allure 3 reporting, run the Playwright suite inside `apps/web/`:

```bash
cd apps/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts
```

*Note: Internal workspace packages retain `@aihot/*` import identifiers solely to preserve low-conflict upstream core engine merges.*
