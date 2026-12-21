# LabourLens (`lavatti/AIHOT`)

**LabourLens** by Artanovskaya — an evidence-backed labour-market intelligence platform built on the AIHOT core engine.

- **Documentation Portal:** [lavatti/AIHOT-labourlens-docs](https://github.com/lavatti/AIHOT-labourlens-docs) (English-first VitePress portal for Users, Editorial & LinkedIn Managers, Platform Operators, and Developers)
- **Active Product / Staging Branch:** `test-server`
- **Core Engine Mirror:** `main` (tracks `KKKKhazix/AIHOT` core improvements — see [docs/upstream-and-release-workflow.md](docs/upstream-and-release-workflow.md))

## Key Modules (`modules/`)

- `modules/labor-indices/` — Rolling 0–100 market indices (`/indices`)
- `modules/country-intelligence/` — Country-grouped labour signals (`/countries`)
- `modules/data-api/` — Authenticated B2B Data API (`/developers`, `/api/data/v1/*`, `/admin/data-api`)
- `modules/research-reports/` — Grounded weekly research reports with `[C#]` citations, dynamic 1200×630 OG cards, and LinkedIn Share Kit (`/reports`, `/admin/research-reports`)

## Local Verification

Run `npm run typecheck`, `npm run test:i18n`, `npm run test:standalone`, `npm run verify:portainer`, and `npm run build -w @aihot/web` locally before pushing to `test-server`.
