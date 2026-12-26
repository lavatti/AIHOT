# Upstream Sync & Release Workflow (`KKKKhazix/AIHOT` → `lavatti/AIHOT`)

## 1. Branch & Environment Roles

| Layer | Location / Branch | Purpose | Rules |
|---|---|---|---|
| **Upstream** | `upstream/main` (`KKKKhazix/AIHOT`) | Author's upstream engine | Read-only reference. Never push here. |
| **Core Mirror** | `origin/main` (`lavatti/AIHOT`) | Clean core engine + shared platform features (i18n/RU, `.env` branding, `SEED_SOURCES=false`, Docker SHA) | **Never** merge LabourLens `industry/`, `site/`, `modules/*`, or Admin MSP here. |
| **Standalone Private Repo** | `artanovskaya/LabourLens` (`main` / `test-server`) | Private LabourLens product repository | Keeps `upstream` remote (`https://github.com/KKKKhazix/AIHOT.git`) for `npm run upstream:triage`. |
| **Staging / Product** | `test-server` (`AIHOT-productization/`) | Active LabourLens product branch (modules, Admin MSP, `industry/`, `site/`, EN/RU) | All product work lands here and is verified locally before pushing once. |
| **Live Staging Runtime** | `../Portainer/` (`docker-compose.yml`, `.env`) | ASUSTOR NAS Portainer stack (`network_mode: host`, port `3080`) | Outside git. Secrets stay only in `Portainer/.env`. Must stay in parity with `.env.example` runtime keys. |

> **Why `origin/main` is not a blind fast-forward of `upstream/main`:**
> Upstream removed `/admin` and `ADMIN_PASSWORD` (`721fba8`, `d5b3c40`), merged Web SSR into API (`bac8245`), and ships Chinese AIHOT content (`b62184c`). Blindly merging `upstream/main` would break LabourLens Admin MSP and overwrite product content.

### Standalone Private Repo (`artanovskaya/LabourLens`) Upstream Sync & Update Checks

When operating from the standalone private repository `artanovskaya/LabourLens`:
1. Keep the read-only `upstream` remote configured:
   ```bash
   git remote add upstream https://github.com/KKKKhazix/AIHOT.git   # if missing
   git fetch upstream
   npm run upstream:triage -- --write
   ```
2. **Private-repo Docker & update checks:**
   - Pass `AIHOT_COMMIT_SHA` at Docker build time (`--build-arg AIHOT_COMMIT_SHA=$(git rev-parse HEAD)`) or keep `.git` in the build context; if `AIHOT_UPDATE_REPO` returns `404`/`401` from GitHub API without auth, `Dockerfile` skips gracefully without failing the build.
   - In runtime `.env`, set `GITHUB_TOKEN` (fine-grained read-only token for `artanovskaya/LabourLens`) if in-app update checks in `apps/web/app/lib/update-check.server.ts` should query the private repo; without `GITHUB_TOKEN`, `404`/`401` responses degrade cleanly to `null`.

---

## 2. Standard Upstream Sync Procedure

1. **Fetch & Triage:**
   ```bash
   npm run upstream:triage -- --write
   ```
   Inspect `_bmad-output/upstream-triage.json` and `.aihot-upstream-decisions.json`.
2. **Classify every new commit:**
   - `adopted`: safe `engineOnly` bugfixes, browser compat, security, or `.env.example` / `deploy/` improvements → cherry-pick into `test-server` (and `origin/main` when core-only).
   - `deferred`: architectural changes requiring adaptation (e.g., `bac8245` single-process SSR) → record in `.aihot-upstream-decisions.json` under `deferred`.
   - `skipped`: upstream deletions of `/admin` or Chinese AIHOT editorial content → record under `skipped`.
3. **Update `.aihot-upstream-base`** to the triaged `upstream/main` SHA **only after** every commit in range is recorded in `.aihot-upstream-decisions.json`.
4. **Reconcile Deployment & `.env` Parity:**
   - `tests/architecture.test.ts` enforces that every variable in `process.env`, `docker-compose.yml`, and `deploy/Caddyfile` (`SITE_DOMAIN`, `PORT`, etc.) is documented in `.env.example`.
   - `npm run verify:portainer` checks that `../Portainer/docker-compose.yml` wires all required runtime keys.

---

## 3. Mandatory Local Gate Before `git push origin test-server`

```bash
npm run typecheck
npm run test:i18n
npm run test:standalone
node scripts/check-migrations.ts
node --test --test-name-pattern="every environment variable|web font sizes|reader-facing web text|static imports" tests/architecture.test.ts
npm run verify:portainer
npm run build -w @aihot/web
cd apps/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts tests/e2e/admin-workflows.spec.ts
```
When backend/DB/module code changes, also run the PG17 integration suite against a disposable RAM-backed container (`aihot-ci-local-pg`).
