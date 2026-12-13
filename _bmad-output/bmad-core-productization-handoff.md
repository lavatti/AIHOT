# BMAD Handoff: AIHOT Core Productization & LabourLens

**Date:** 2026-12-13  
**Repository:** `https://github.com/lavatti/AIHOT.git`  
**Target Working Branch:** `test-server`  
**Status of New Mission:** `NOT STARTED` (brief captured for cross-environment BMAD continuation; execution halted per user `стоп` before Phase 1).

---

## 1. Verified Repository Baseline

| Ref / Artifact | State / SHA | Notes |
|---|---|---|
| `origin/main` | `4b384693b2253ed0fcbc29d6cb37b0720969a7d4` | Unchanged; do NOT modify or sync upstream (`KKKKhazix/AIHOT`) |
| `origin/develop` | `0d413b2609eb2a138e8f8ea194a3fc77c5837664` | PR #2 (`feature/ui-locale-separation`) merged; CI run `49033898771` passed (`web`, `backend`, `docker`, `check`) |
| `origin/test-server` | Branched from `0d413b2` (`dafdb5c` + this handoff) | Contains `docs/release/test-server-handoff.md` |

### Existing BMAD & Release Artifacts in Repo
- `_bmad-output/ui-locale-architecture.md` — UI/Content/Generation locale separation architecture & audit
- `_bmad-output/ui-locale-call-site-inventory.md` — 205 call-site rows across 73 web files
- `_bmad-output/ui-russian-review-package.md` — 19 Russian UI strings (`RU_REVIEW_STATUS = "pending-human-review"`)
- `docs/release/test-server-handoff.md` — `test-server` Compose compatibility, asset paths, smoke checks, rollback

### Local Workspace Caveat (`/mnt/workspace/Artanovskaya-projects/AI_Content_System/AIHOT`)
- That local checkout is still on `feature/ui-locale-separation` (`14b24dd`) and holds **17 unrelated uncommitted/untracked files** from an editorial-review / `industry/sources.labour-market.candidate.json` workstream.
- **Rule:** Do NOT delete, revert, stage, or commit those 17 files. Work in a clean `git worktree` from `origin/test-server` unless working in a fresh clone.

---

## 2. Hard Boundaries (Carry Forward)

1. Do NOT touch production, production configs, secrets, data, or volumes.
2. Do NOT connect to NAS / ASUSTOR / Portainer / server containers / server FS.
3. Work on branch `test-server` (never `main`, never sync `upstream`).
4. No destructive DB operations; do not change user `docker-compose.yml` without proven necessity.
5. Do NOT claim Russian UI is release-approved while `pending-human-review` holds.
6. Do NOT write implementation-coupled tests (e.g. CSS class names or internal constants) instead of behavioral tests.
7. Do NOT start mass edits before Phase 1 Discovery & Audit and Phase 2 Architecture Decisions are recorded in `_bmad-output/`.

---

## 3. Queued BMAD Mission Scope

**Goal:** Productize AIHOT as a reusable core for ~20 independent thematic sites, with **LabourLens** (`labourlens.artanovskaya.com`) as the first configured project, while fixing the root causes in the QA/testing system so regressions are caught automatically before users see them.

### Phase 1 — Parallel Discovery & Audit (Subagents A–E)
Before any mass changes, inspect `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/customize.md`, `docs/deploy.md`, `docs/release/test-server-handoff.md`, `package.json`, `_bmad-output/*`, tests, CI workflows, and browser test setup across 5 independent tracks:

- **Direction A — Core Architecture & Project Config:** Separation of AIHOT Core vs. site config (`site/site.ts`, `.env.example`, `site/brand/`, `industry/`, `modules/*`, hardcoded strings in components/DB).
- **Direction B — Localization:** Full string inventory across public UI + Admin (`apps/web`, `apps/api`, errors, modals, forms, tooltips, loading/empty states) for `en` / `ru` / `zh`; investigate Admin language switching (currently lacking/Chinese) and guarantee UI locale never triggers data collection, LLM calls, embeddings, DB writes, or content-locale changes.
- **Direction C — Branding:** Full repo search for `MyHOT`, `MyHOT后台`, `回到 MyHOT`, `AIHOT`, `Powered by AIHOT`, `aihot.news`, Chinese core names, logos, favicons, OG, manifest, footer, admin layout, emails/API responses; separate technical IDs from user-facing strings; build branding source matrix.
- **Direction D — QA & Test Infrastructure:** Root-cause why obvious UI/i18n/branding bugs reached users despite existing tests (`npm test`, GitHub Actions, unlinked tests, mocks, browser/mobile/admin/i18n/branding gaps, flakiness, token/time cost, responsibility matrix).
- **Direction E — Independent Technical Audit:** Cross-check findings of A–D, flag contradictions, prevent unnecessary abstractions, and verify evidence independently.

### Phase 2–6 — Execution Sequence (After Audit Sign-off)
- **Phase 2:** Record Core/Project split, branding source of truth, localization architecture, `AIHOT_RELEASE` + commit SHA versioning, test system design, and DoD in `_bmad-output/`.
- **Phase 3:** Build QA & quality gates first (fast local mode + full CI suite + automated regression, localization, branding, responsive browser E2E, accessibility, smoke).
- **Phase 4:** Implement LabourLens config (`labourlens.artanovskaya.com`), branding cleanup, public + admin EN/RU/ZH localization, `Appearance / More` responsive fix (`375px`, `390px`, `768px`, `1280px`, `1440px`), `AIHOT_RELEASE` + commit SHA in admin & health endpoint, and update project docs (10 required doc areas).
- **Phase 5:** Independent subagent verification against acceptance criteria (not trusting implementer claims).
- **Phase 6:** Full CI, browser E2E, 3-language + responsive + branding + version + `test-server` smoke verification, and 14-point structured report (`DONE` / `PARTIAL` / `BLOCKED` / `NOT STARTED`).
