> **LEGACY / UPSTREAM REFERENCE ONLY:** Superseded for LabourLens by [docs/upstream-and-release-workflow.md](../docs/upstream-and-release-workflow.md) and the [LabourLens Documentation Portal](https://github.com/lavatti/AIHOT-labourlens-docs).

# AIHOT — Test Server Deployment Handoff

**DEPLOYMENT SCOPE: TEST DEPLOYMENT ONLY — NO PRODUCTION AUTHORIZATION.**
This handoff authorizes deploying only to the dedicated test server / test stack from our fork. Production deployment, modifying `main`, or altering production databases/volumes is **not** authorized.

---

## 1. Repository & Branch

- **Fork URL:** `https://github.com/lavatti/AIHOT.git`
- **Branch:** `test-server`
- **Base `develop` merge commit:** `0d413b2609eb2a138e8f8ea194a3fc77c5837664` (PR #2: `feature/ui-locale-separation` → `develop`)
- **`main` baseline (unchanged):** `4b384693b2253ed0fcbc29d6cb37b0720969a7d4`
- **Compose compatibility:** `docker-compose.yml` has **zero diff** against both `4b38469` (`main`) and `638eca7` (`develop` baseline) and can be used unchanged.

---

## 2. Compose Configuration & Runtime Topology

- **Compose file path:** `docker-compose.yml` (project name: `aihot`)
- **Optional HTTPS profile:** `docker-compose --profile https up -d --build` (adds `caddy` using `./deploy/Caddyfile`)
- **Services:**
  - `db` (`postgres:17-alpine`) — healthcheck: `pg_isready -U aihot -d aihot` (interval `5s`, timeout `5s`, retries `30`)
  - `setup` (`aihot-app`, `restart: "no"`) — runs `node scripts/migrate.ts && node scripts/seed.ts` once `db` is healthy
  - `api` (`aihot-app`) — runs `node apps/api/src/main.ts` on internal port `3001` (`API_HOST=0.0.0.0`, `API_PORT=3001`), depends on `setup` (`service_completed_successfully`)
  - `worker` (`aihot-app`, `stop_grace_period: 515s`) — runs `node apps/worker/src/main.ts`, depends on `setup` (`service_completed_successfully`)
  - `web` (`aihot-app`) — runs `node apps/web/server.ts` on `${PORT:-3000}:3000` (`WEB_HOST=0.0.0.0`, `WEB_PORT=3000`), depends on `api` (`service_started`)
  - `caddy` (`caddy:2-alpine`, profile `https` only) — ports `80:80`, `443:443`
- **Ports:**
  - Public web: `${PORT:-3000}:3000` (HTTP)
  - Optional Caddy: `80:80`, `443:443`
  - Internal API: `3001` (not published to host)
  - Internal PostgreSQL: `5432` (not published to host)
- **Volumes:**
  - `db` → `/var/lib/postgresql/data` (on `db`)
  - `data` → `/data` (on `setup`, `api`, `worker` via `AIHOT_DATA_DIR=/data`)
  - `caddy` → `/data` (on `caddy`, profile `https` only)
- **Migration behavior:** `setup` runs `node scripts/migrate.ts && node scripts/seed.ts` before `api` and `worker` start. No new database migrations were added by the UI Locale feature (`bb4b281..14b24dd`).

---

## 3. Required Environment Variable Names (No Secret Values)

From `.env.example` and `docker-compose.yml` (`env_file: .env`):

- **Core / URLs / Security:**
  - `SITE_URL`
  - `ADMIN_PASSWORD`
  - `SESSION_SECRET`
  - `IMG_PROXY_SIGN_SECRET`
  - `POSTGRES_PASSWORD`
  - `PORT` (optional, default `3000`)
  - `TRUST_PROXY` (default `false`)
  - `SITE_DOMAIN` (only for `--profile https` Caddy)
  - `AIHOT_RELEASE` (optional)
- **AI / LLM:**
  - `LLM_BASE_URL`
  - `LLM_API_KEY`
  - `LLM_MODEL`
  - `LLM_EXTRA_JSON`
  - `MODEL_CALLS_ENABLED` (keep `false` on test server unless intentionally testing AI calls)
- **Ingestion / Integrations / Feature flags:**
  - `COLLECT_ENABLED`
  - `INGEST_RATE_LIMIT` (optional, default `10`)
  - `FEISHU_CONTENT_PUSH_ENABLED`
  - `FEISHU_INTERNAL_ENABLED`
  - `INDEXNOW_SUBMIT_ENABLED`
  - `BAIDU_PUSH_ENABLED`

---

## 4. Migration & Backup Cautions

1. **Take a PostgreSQL backup before switching branches or starting `setup`:**
   - Ensure the existing test `db` volume is backed up (`pg_dump` from the running `db` service) before any redeploy.
2. **Never run `docker compose down -v`** on the test server if you want to preserve test data; `-v` destroys `db` and `data` volumes.
3. **Do not point the test stack at any production database or NAS production volume.**
4. **Verify `MODEL_CALLS_ENABLED` and `COLLECT_ENABLED`** in `.env` match test-server expectations before starting `worker`.

---

## 5. Health & Smoke Checks

After deploying `test-server` (`docker compose up -d --build`):

1. **Container & service health:**
   - `docker compose ps` — `db` (`healthy`), `setup` (`exited (0)`), `api` (`running`), `worker` (`running`), `web` (`running`).
2. **HTTP health endpoint:**
   - `curl -fsS http://127.0.0.1:${PORT:-3000}/api/health`
3. **Full route & MCP smoke check (from repo root):**
   - `node scripts/smoke.ts --base http://127.0.0.1:${PORT:-3000}`
   - `node scripts/mcp-check.ts http://127.0.0.1:${PORT:-3000}/api/mcp`
4. **UI Locale smoke check:**
   - Load `/` in a clean browser context → default UI is English (`html[data-ui-locale="en"]`).
   - Open `More` menu → switch `Language` to `Русский` → verify `html[data-ui-locale="ru"]`, `aihot-ui-locale=ru` in `localStorage`, and **zero** `/api/` requests triggered by the switch.
   - Load `/admin/login` → verify Admin remains Chinese (`zh`) regardless of `aihot-ui-locale`.

---

## 6. Rollback Procedure

If an issue is found on the test server:
1. Switch the test deployment back to the previous verified `develop` commit (`638eca757e83cc0c6553d7e0bfef503a2017922c`) or previous tag/commit.
2. Rebuild and restart without removing volumes:
   `docker compose up -d --build`
3. If database state was modified unexpectedly, restore from the pre-deploy `pg_dump` backup into `db`.
4. Re-run `curl -fsS http://127.0.0.1:${PORT:-3000}/api/health` and `node scripts/smoke.ts`.

---

## 7. Branding & Typography Assets and Inspection Checklist

### Exact Repository Asset Paths
- **Primary & header logo:** `site/brand/Logo.tsx` (`Wordmark`, `RingMark`) and `site/brand/logo.svg` (rendered in `apps/web/app/components/shell/Sidebar.tsx`, `apps/web/app/features/feed/Filters.tsx`, `apps/web/app/root.tsx`, `apps/web/app/routes/feedback.tsx`)
- **Admin logo:** Uses `RingMark` and `Wordmark` from `site/brand/Logo.tsx` (in `apps/web/app/routes/admin/layout.tsx`, `apps/web/app/routes/admin/module-layout.tsx`, `apps/web/app/routes/admin-login.tsx`; no separate admin logo file)
- **Favicon & icons:** `site/brand/favicon.ico` (linked in `apps/web/app/root.tsx`), `site/brand/icon.png`, `site/brand/icon-192.png`, `site/brand/apple-icon.png`
- **Open Graph images:** Dynamically generated by `apps/api/src/routes/og.ts`, `packages/backend/src/media/og.ts`, `packages/backend/src/publication/og.ts` using `assets/og-fonts/noto-sans-sc-400.ttf` and `assets/og-fonts/noto-sans-sc-700.ttf`, configured by `CARDS` in `site/site.ts`
- **Theme colors & CSS variables:** `apps/web/app/app.css`
  - Light (`:root`): `--bg: #faf9f6`, `--surface: #ffffff`, `--ink: #202a30`, `--accent: #176b75`
  - Dark (`[data-theme="dark"]`): `--bg: #13191c`, `--surface: #1a2226`, `--ink: #e7eceb`, `--accent: #12ccd8`
  - `<meta name="theme-color">` in `apps/web/app/root.tsx`
- **Font stacks & typography:** `apps/web/app/app.css` (`--font-sans`, `--font-mono`, `--font-ui`, `--font-sans-ru`, `:root[data-ui-locale="ru"]`, `[data-font="browser"]`, `.prose`, `.admin-area`) and `apps/web/app/lib/local-state.ts` (`APPEARANCE_BOOT_SCRIPT`)

### Practical Inspection Checklist for Operations Agent
- [ ] **Current logo (desktop & mobile):** `Wordmark` in desktop sidebar and `RingMark` / `Wordmark` in mobile/filter views render sharply with no overlap or clipping.
- [ ] **Light & dark backgrounds:** Logo, borders, and `--accent` (`#176b75` light / `#12ccd8` dark) have clear contrast in both light and dark modes.
- [ ] **Favicon & browser tab:** `/favicon.ico` loads with HTTP 200 and displays correctly in browser tabs and bookmarks.
- [ ] **Open Graph preview:** `/og/pages/site.png` (and `/og/site.png` if served) renders cleanly with legible text and no broken glyphs.
- [ ] **English / Russian / Chinese glyph rendering:**
  - English (`en`): system sans stack renders cleanly.
  - Russian (`ru`): Cyrillic (including `Ё`/`ё`) renders cleanly without mixed-metrics fallback; Chinese content titles inside Russian UI remain legible.
  - Chinese (`zh`): CJK characters render cleanly with no tofu boxes.
- [ ] **System font & browser font modes:** Switching `Font` between `Site font` and `Browser font` in `More` menu updates typography as expected, and `.prose` article bodies stay on `--font-sans` in `Site font` mode.
- [ ] **Layout clipping & responsive behavior:** Check `More` menu, bottom `TabBar`, `BackLink`, `OutlineSheet`, and `Lightbox` at mobile (375px) and desktop (1280px+) widths under `en`, `ru`, and `zh` for text truncation or overflow.

---

## 8. Known Limitations & Release Blockers

1. **Russian translations (`19` strings in `packages/contracts/src/ui-ru.ts`) are `pending-human-review`:**
   - Technically validated (`19/19`), but **0/19** have independent qualified Russian linguistic review or owner approval. **Do not treat Russian UI as release-approved.**
2. **Untested client platforms:** macOS, Windows, Android, and iOS manual typography checks have not been performed yet.
3. **CDP glyph inspection (`CSS.getPlatformFontsForNode`):** Remains `todo` in the Linux test container.
4. **Test-only scope:** Only test-server deployment is authorized. Production deployment remains blocked until all release blockers are resolved and separately approved by the owner.
