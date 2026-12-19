# BMAD Research & Integration Assessment — `KKKKhazix/khazix-skills`

- **Target repository:** `lavatti/AIHOT` (branch `test-server`, worktree `AIHOT-productization`, commit `3ec55e3`)
- **External repository:** `https://github.com/KKKKhazix/khazix-skills` (tag `v1.4.3` + `#93`, `SHA d7d6b2b20e6372e9be012d57897b7113d49b4f96`, inspected read-only in `/tmp/khazix-skills-research`)
- **BMAD Agents:** Mary (`bmad-agent-analyst`), Winston (`bmad-agent-architect`), John (`bmad-agent-pm`), Sofia (`bmad-agent-po`)
- **Status:** **Proposed Research & Backlog Only (Unapproved — No implementation started)**

---

## 1. Khazix Skills Research Report (`SHA d7d6b2b20e6372e9be012d57897b7113d49b4f96`)

### 1.0 Executive Summary (README vs. Code Reality)
- `README.en.md` (`README.en.md:27-35, 59-77`) presents 7 skills as a cohesive suite. Code inspection confirms the packaging/hygiene claims (`scripts/validate-package.py:1-48`, `.github/workflows/validate.yml:1-26`), **with key reality nuances**:
  - `leader`, `neat-freak`, `hv-analysis`, and `khazix-writer` are **instruction-only / stateless** (`STATES.md:25-27`), with only two helper scripts across all four (`neat-freak/scripts/audit-inventory.sh`, `hv-analysis/scripts/md_to_pdf.py`). `leader` and `khazix-writer` have **zero executable scripts and zero dedicated tests**.
  - `tests/evals/neat-freak/validate.py:39-143` is deterministic structural regression only (lengths, markers, JSON syntax, fixture existence) — it **does not** run an LLM or execute the 11 behavioral evals in `evals.json`.
  - `tests/test_hv_report.py:21-46` tests HTML rendering only — it **does not** test `weasyprint` PDF generation.
  - `tests/test_agent_cast.py:1-898` mocks all child CLIs (`FAKE_CLAUDE_SCRIPT`, `FAKE_ACP_SCRIPT`, `FAKE_ZCODE_SCRIPT`, `FAKE_OPENCLAW_SCRIPT`) — real CLI binaries are not tested in CI.
  - `agent-cast` `write=False` / `read` mode is **not** an OS/CLI sandbox; it is prompt-level instruction plus post-hoc diff detection (`cast.py:514-525, 626-667, 902, 961-967, 1168-1176`).

### 1.1 Repo Governance & Packaging (`AGENTS.md`, `STATES.md`, `LICENSE`, `validate-package.py`, `validate.yml`)
- **`AGENTS.md` (lines 1-55):** Maintainer/patrol-agent runbook: byte-for-byte mirror discipline for `aihot/` (`AGENTS.md:7`), `git archive` + `.gitattributes` `export-ignore` + `SHA256SUMS` + `.claude-plugin/marketplace.json` (`AGENTS.md:8-9`), autonomous PR/issue triage (`AGENTS.md:13-33`), prompt-injection redlines (`AGENTS.md:37-39`), and fork CI approval (`AGENTS.md:41-45`).
- **`STATES.md` (lines 1-27):** Explicit inventory of stateful tools (`storage-analyzer`, `aihot/install.sh`, `agent-cast`) vs. stateless prompt skills (`leader`, `khazix-writer`, `neat-freak`, `hv-analysis` at `STATES.md:25-27`).
- **`scripts/validate-package.py` (48 lines):** Enforces Agent Skills frontmatter (`name == dir.name`, `<=64` chars, `description <=1024`, `compatibility <=500`), relative links, no `tests/`/`evals/` inside shipped skill dirs, no duplicate `LICENSE`/`.gitignore` outside `aihot/`, `aihot/manifest.sha256` integrity, `marketplace.json` parity, valid JSON in `*/references/*.json`, `.gitattributes` `export-ignore`, and `/Users/<name>/` path-leak detection (`validate-package.py:9, 25-47`).
- **`.github/workflows/validate.yml` (26 lines):** Runs `on: push` (`main`) and `on: pull_request` across `ubuntu-latest`, `macos-latest`, `windows-latest` with Python 3.13 (`markdown==3.11.2`, `PyYAML==6.0.3`). **Critical AIHOT conflict:** AIHOT `AGENTS.md` §1 strictly forbids `on: push` / `on: pull_request` GitHub Actions triggers on `test-server` due to GitHub Free tier Actions lock risk.

### 1.2 Skill-by-Skill Inspection

| Skill | Real Architecture & Scripts | What It Solves Well | Conflicts & Limitations |
|---|---|---|---|
| **`leader`** (`leader/SKILL.md`, `references/anatomy.md`, `references/style.md`) | Pure markdown skill (0 scripts, 0 tests). 6-section `<=4000`-char `/goal` brief + Exploratory mode (`anatomy.md:3-54`) + optional humorous style (`style.md:1-59`). | **Task 0** baseline/command verification (`anatomy.md:23-24`), explicit anti-cheating bans (`.skip`, relaxed assertions, mocking SUT, `\|\| true`), **reverse verification** red→green proof (`anatomy.md:28`), hidden manager spot-checks ("暗卷", `SKILL.md:27`), `PROGRESS.md`/`BLOCKED.md`, N-round stop-loss. | Conflicts with BMAD ticket tree (`program`/`initiative`/`epic`/`story`) and `/goal` UX; Chinese-only; zero automated enforcement of 4000-char limit or `PROGRESS.md`. |
| **`neat-freak`** (`neat-freak/SKILL.md`, `references/{agent-paths,governance,sync-matrix,verification}.md`, `scripts/audit-inventory.sh`, `tests/evals/neat-freak/`) | Markdown skill + read-only 107-line Bash `audit-inventory.sh` + structural `validate.py` (`145` lines). | 3-layer sync (`CLAUDE.md`/`AGENTS.md`, `README`/docs, memory), truth hierarchy (`code/live > user > docs > memory`), "merged != deployed != live verified" (`SKILL.md:25`, `verification.md:5-27`), old-name grep sweep (`SKILL.md:49`), read-only vs. editable memory taxonomy (`agent-paths.md:45-49`), `audit-inventory.sh` rule-chain & symlink scan. | Direct in-place rule edits (`SKILL.md:55-63`) conflict with `bmad-project-context`'s managed block + approval ledger; "no fixed handoff file" (`SKILL.md:67`) conflicts with AIHOT `memlog-aihot-current.md`. `validate.py` does not run LLM evals or execute `audit-inventory.sh`. |
| **`hv-analysis`** (`hv-analysis/SKILL.md`, `references/schema.json`, `scripts/md_to_pdf.py`, `tests/test_hv_report.py`) | Markdown skill + 162-line checklist JSON + 318-line HTML/PDF renderer (`md_to_pdf.py`) + 50-line HTML test. | Longitudinal (causal path-dependency) + Cross-sectional (competitors + real user voices) + Intersection (3 scenarios with 1-year signals) (`SKILL.md:63-112`), 4-field source ledger, uncertainty tags (`SKILL.md:44-57`), print-ready HTML/PDF export. | Overlaps with `bmad-deep-recon` (which already owns `claims.md` + research firewall); `md_to_pdf.py` hardcodes Chinese cover/footer/meta (`研究时间`, `所属领域`, `研究对象类型`, `md_to_pdf.py:213, 248`); `weasyprint` PDF output untested in CI. |
| **`khazix-writer`** (`khazix-writer/SKILL.md`, `references/{content_methodology,quality-check,style_examples}.md`) | Pure markdown skill (0 scripts, 0 tests). | HKR topic rubric (`content_methodology.md:25-32`), strict anti-fabrication (`SKILL.md:45-68`), 4-layer anti-AI-slop quality check (`quality-check.md:1-94`), rising-beat (`升番`) ordering. | Hardcoded to Chinese WeChat personal voice; bans markdown subheadings and bullet lists (`SKILL.md:133, 228`); overlaps with `bmad-creative-agent-director` (Clio + `creative_lint.py`). |
| **`agent-cast`** (`agent-cast/cast.py` 2059 lines, `agents.json`, `scenes/*`, `tests/lint_agent_cast.py`, `tests/test_agent_cast.py`) | Zero-dependency Python 3 CLI dispatching 15 CLIs (`codex`, `claude`, `agy`, `zcode`, `openclaw`, `acp`) with `.cast.lock`, `AGENT_CAST_ACTIVE=1`, 5 scenes (`plan`, `check`, `work`, `review`, `ask`). | Cross-model second-opinion pattern; `--env-file` without storing secrets in `config.json` (`cast.py:1726-1731`); `lint_agent_cast.py` AST undefined-name check (`300` lines). | **No real isolation** in `write=False` mode (see §4); `AGENT_CAST_ACTIVE=1` bypassable via `env -u`; encourages sandbox escape (`SKILL.md:7`); `work` scene conflicts with BMAD lifecycle, `invoke_subagent`/`swarm`, and `AdminService` governance. |
| **`aihot`** (`aihot/SKILL.md`, `install.sh` 525 lines, `manifest.sha256`, `agents/openai.yaml`, `tests/test_installer.py`) | 3-file skill package + hardened Bash installer (`install.sh`) querying `https://aihot.news/api/v1/agent/*` via `curl --compressed`. | SHA-256 verified install + atomic rollback + lockfile + legacy migration (`install.sh:274-309`); explicit untrusted-data prompt-injection guard (`SKILL.md:37-42`). | Points to upstream `aihot.news` (Virxact), colliding with `lavatti/AIHOT` (`LabourLens`); MIT applies only to the 3 skill files (commercial API/data use prohibited); persistent `.aihot-actor-id` UUID telemetry unless `--no-actor`. |
| **`storage-analyzer`** (`storage-analyzer/SKILL.md`, `scripts/{scan,build_report,server}.py`, `tests/test_storage*.py`) | Python 3 stdlib scanner (`504` lines) + static report builder (`57` lines) + `127.0.0.1:0` action server (`381` lines). | Strong local server guardrails: random session token, `Host` header DNS-rebinding check (`server.py:305`), `RM_ALLOW`/`TRASH_ALLOW`/`OPEN_ALLOW`, `HOME`-scoped + anti-`.git`/symlink checks (`server.py:194-219`), `\u003c` XSS escaping, per-item `done` tracking. | Desktop disk-cleanup utility outside AIHOT/BMAD scope; trusts Agent-generated `analysis.json` (confused-deputy risk if folder names inject prompts); OS trash/open primitives untested in CI. |

---

## 2. AIHOT / BMAD Capability Gap Matrix (`A`–`G`)

| Capability | Khazix implementation | Existing AIHOT/BMAD | Gap | Proposed BMAD integration | Priority |
|---|---|---|---|---|---|
| **A. Independent cross-model review & critique (`agent-cast`)** | `agent-cast/cast.py` + `agents.json` + `scenes/*.md`. Spawns 15 external CLIs with `.cast.lock`, `AGENT_CAST_ACTIVE=1`, `--env-file`, and post-hoc diff snapshots. | `bmad-review` runs parallel independent subagent lenses on the **same** model family (`invoke_subagent`). `AIHOT-productization` has LiteLLM + `codex` wire_api (`3ec55e3`) for runtime validation (`stage36-phase-c-agent.mjs`), not wired into BMAD review. | No true cross-model second-opinion reviewer in `bmad-review`. Importing `agent-cast` wholesale would introduce a parallel orchestrator (`work` scene can edit files, `config.json`/`state.json` outside `_bmad/`), bypassing BMAD lifecycle control and hard isolation. | Add an optional **advisory-only second-model lens** inside `bmad-review` (invoking isolated `codex`/LiteLLM read-only review on staged diff/doc with zero write/decision rights). Do **not** import `agent-cast` `work` scene or state/config layer. | **P1** |
| **B. Goals, measurable criteria, evidence, anti-cheating, stop conditions, progress tracking (`leader`)** | `leader/SKILL.md` + `references/anatomy.md`. Enforces `<=4000`-char `/goal` briefs, Task 0 baseline & command check, anti-cheating rules (`skipped == 0`, no `.skip`/mocking SUT, no grep/exit-0-only checks), reverse verification, frozen grading criteria, hidden scratchpad checks, N-round stop rule, `PROGRESS.md`/`BLOCKED.md`. | `bmad-agent-po` + `bmad-build` / `bmad-build-auto` + `bmad-tea*` + `AGENTS.md` local-first gate. Ticket tree has Requirements & Constraints, `bmad-tea-trace` checks coverage gates, `decision-log.md` records owner decisions. | No mandatory **Task 0** command/baseline check before implementation; no explicit **anti-cheating / reverse-verification** gate in `bmad-build` / `bmad-tea`; acceptance criteria can be softened or satisfied by trivial checks unless frozen in ticket + verified by TEA. | Embed Task 0 baseline verification, immutable ticket AC freeze, explicit anti-cheating & reverse-verification checklist into `bmad-agent-po` story template + `bmad-build` / `bmad-tea` execution gates. | **P0** |
| **C. Code/doc/ADR/`AGENTS.md`/memory sync (`neat-freak`)** | `neat-freak/SKILL.md` + `scripts/audit-inventory.sh` + `references/{sync-matrix,governance,verification,agent-paths}.md`. Read-only inventory of rule chains/markdown/symlinks/git; old-name grep across docs; truth hierarchy; edit-in-place; deletion candidate list requiring approval. | `bmad-project-context` (`setup/adopt/refresh/record/audit` for `AGENTS.md`) and `_bmad-output/memlog-aihot-current.md` (manual session continuity rule in `AGENTS.md`). | `bmad-project-context` only governs `AGENTS.md` blocks—it lacks a cross-doc `sync-matrix` (API/env/DB/deployment → `README`, `docs/`, `memlog`, `Portainer/`), lacks an automated read-only `audit-inventory` script, and `memlog` updates are manual without stale-reference grep. | Integrate `audit-inventory.sh` (read-only) and `sync-matrix` rules into `bmad-project-context` (`refresh`/`audit`) and add a post-task doc/memlog sync step (old-slug grep + live-evidence check) before milestone close. | **P1** |
| **D. Evidence-based competitor/tech/product research (`hv-analysis`)** | `hv-analysis/SKILL.md` + `references/schema.json` + `scripts/md_to_pdf.py`. Longitudinal + cross-sectional + 3-scenario intersection; source ledger; conflict/gap tagging; PDF/HTML export. | `bmad-deep-recon` has research firewall, `claims.md` ledger via `recon_kit.py`, `draft`/`process`/`run`/`codebase` modes, `selection.md`, `market`/`competitive` packs. | `bmad-deep-recon` lacks `hv-analysis`'s explicit **causal path-dependency + intersection scenario** synthesis structure for product/competitor strategy and has no built-in PDF export (`md_to_pdf.py`). | Adapt `hv-analysis` longitudinal/cross-sectional/intersection structure (and `schema.json` gap checklist) into `bmad-deep-recon` `competitive`/`market` packs, and optionally adopt `md_to_pdf.py` as an export helper. | **P2** |
| **E. Agent Skills distribution, safe external Agent API & read-only integrations (`aihot`)** | `aihot/SKILL.md` + `install.sh` + `manifest.sha256` + `agents/openai.yaml`. Public read-only skill querying `https://aihot.news/api/v1/agent/*` with `--compressed`, prompt-injection guard, no user credentials, `.aihot-actor-id`, SHA-256 verified install + rollback. | `AIHOT-productization` already implements `/api/v1/*`, `/api/v1/agent/*`, `/api/mcp` (`apps/api/src/routes/mcp.ts`, anonymous read-only with `TRUST_META`), and `/api/admin/mcp` (`apps/api/src/routes/admin-mcp.ts`, 22 scoped tools, Bearer `service_tokens`, CIDR allowlist, L1/L2 `admin_approvals`, `redactSecrets`, `audit_log` hash chain). | No public `LabourLens` Agent Skill package (`SKILL.md` + `install.sh` + `manifest.sha256`) exists yet for external agents to consume `/api/v1/agent/*` safely. | Keep `AIHOT-productization` backend/MCP as the sole authoritative implementation. Optionally ship a thin, read-only `labourlens` Agent Skill (modeled on `aihot` safety rules + `manifest.sha256`) after Stage 4 domain setup. | **P2** |
| **F. Operation safety, action confirmation & partial-failure handling (`storage-analyzer`)** | `storage-analyzer/SKILL.md` + `scripts/{scan,build_report,server}.py` + `STATES.md`. Localhost `server.py` with per-run token + `Host` check + 3-tier path whitelist + whole-batch validation + per-item `done` tracking. | `AIHOT-productization` has a stronger enterprise pattern for admin ops: `admin/principal.ts`, `admin/approvals.ts` (`dry_run: true` → `admin_approvals` + `params_hash` + `withIdempotency` + atomic `used_at`), `packages/backend/src/audit.ts`. | `storage-analyzer` itself is a desktop disk-cleanup utility (irrelevant to AIHOT). Its partial-failure `done`-tracking UX lesson only matters if AIHOT adds multi-item batch admin actions in `/admin/approvals` or UI. | **Reject** `storage-analyzer` skill. Reuse its partial-failure `done`-set principle only as a UX/API check for any future batch admin mutations in AIHOT. | **P2 (Pattern note only)** |
| **G. Other repo mechanisms (`STATES.md`, `validate-package.py`, `khazix-writer`)** | `STATES.md` state boundaries; `scripts/validate-package.py` Agent Skills hygiene + `/Users/` leak scan; `khazix-writer` 4-layer anti-slop + HKR rubric. | `_bmad-output/memlog-aihot-current.md`, `AGENTS.md`, `tests/architecture.test.ts`. No `STATES.md` boundary doc, no `validate-package.py` for custom skills. | Without `STATES.md`, agents confuse static skill instructions/fixtures with live runtime state. `khazix-writer` is persona-coupled to Chinese WeChat essays. | **Adopt** `STATES.md` boundary pattern (`P0`); **Adapt** `validate-package.py` for distributed skills (`P2`); **Reject** `khazix-writer`. | **P0 (`STATES.md`), P2 (`validate-package.py`), Reject (`khazix-writer`)** |

---

## 3. Target BMAD Integration Architecture

BMAD remains the **sole lifecycle controller** across the delivery pipeline:
1. **Discovery & Architecture (`bmad-agent-analyst` Mary / `bmad-deep-recon`, `bmad-agent-architect` Winston):** Produces decision-grade research (`claims.md`) and technical/domain architecture.
2. **Product & Backlog (`bmad-agent-pm` John, `bmad-agent-po` Sofia):** Owns the ticket tree (`program-*` / `initiative-*` / `epic-*` / `story-*`). Requirements and Acceptance Criteria (AC) are **frozen** at story readiness.
3. **Implementation (`bmad-build` / `bmad-build-auto`):** Executes **Task 0 (baseline & command verification)** first, implements within ticket scope, and logs progress/blockers.
4. **Quality & Verification (`bmad-tea*`):** Runs test design, coverage traceability (`bmad-tea-trace`), and **anti-cheating / reverse verification** before review.
5. **Review (`bmad-review`):** Runs independent lenses (`edge-case`, `adversarial`, `verification-gap`, etc.). **Second-model reviewers** (e.g., `codex` / LiteLLM) may run **only** as an **advisory read-only lens** inside `bmad-review`—with **zero** decision rights, **zero** file-edit rights, and **zero** lifecycle/orchestration control.
6. **Post-Task Doc & Knowledge Sync (`bmad-project-context` + `memlog-aihot-current.md`):** Before closing a milestone, runs read-only inventory + old-slug grep + live-state verification to keep `AGENTS.md`, `docs/`, `Portainer/`, and `memlog` aligned with code.

### Enforcement of the 9 Governance Guarantees

| # | Governance Guarantee | Enforcement Mechanism in Target Architecture |
|---|---|---|
| 1 | **Anti-false-PASS** | `bmad-build` and `bmad-tea` forbid `.skip`, relaxed assertions, mocking the SUT, or `\|\| true`. Local gate (`AGENTS.md`) requires `skipped == 0` on mandatory suites (`test:i18n`, `architecture.test.ts`, `admin-msp.test.ts`, Playwright) and baseline test counts `>=` prior milestone. |
| 2 | **Baseline / command check** | Mandatory **Task 0** in `bmad-build` / `bmad-agent-po` stories: every referenced command, script, and baseline test count must be executed and recorded *before* code edits begin. If Task 0 fails or numbers mismatch, execution halts (`BLOCKED`). |
| 3 | **Immutable AC** | Ticket ACs (`bmad-agent-po`) are frozen once `ready`. Dev/build agents cannot edit AC or lower thresholds (`tests/i18n-collect-baseline.json`, `RU_REVIEW_STATUS`, test assertions) to make a run pass; spec contradictions escalate to PO/owner (`decision-log.md`). |
| 4 | **Factual verification beyond grep / exit code** | Acceptance requires behavioral evidence (actual HTTP/MCP calls, DB state assertions, Playwright DOM/title/overflow checks) plus **reverse verification** for silent-failure paths (deliberately trigger a failure or negative test and capture the rejection output). |
| 5 | **Reviewer independence** | `bmad-review` stages diffs/claims to isolated temp files; lenses run without seeing sibling findings; advisory second-model reviewers run in read-only sandbox/worktree with no write permissions and cannot approve or merge. |
| 6 | **External agent execution safety** | External runtime agents only access `/api/mcp` (anonymous read-only) or `/api/admin/mcp` (Bearer `service_tokens`, `ADMIN_MCP_ALLOWED_CIDRS`, rate-limited, scoped `tools/list`, L0/L3 stripped by `agentPrincipal`). Public skills enforce `GET`-only and treat fetched content as untrusted data. |
| 7 | **Human vs Agent separation** | Enforced in code (`packages/backend/src/admin/principal.ts` `humanPrincipal` vs `agentPrincipal`, `assertHuman`), L2 two-step `admin_approvals` (`dry_run: true` → human approval in `/admin/approvals` → `approval_id` with `params_hash` + `used_at`), and BMAD owner gates (`owner-decisions.md`). |
| 8 | **No duplicate / conflicting skills** | Single canonical skill per capability in `.agents/skills/` (`bmad-review`, `bmad-project-context`, `bmad-deep-recon`, `bmad-build`, `bmad-tea*`). `khazix-skills` tools are **not** installed alongside BMAD; only vetted patterns are merged into existing BMAD skills. |
| 9 | **Reproducible decision logging** | Owner/architecture decisions logged with IDs and evidence in `_bmad-output/decision-log.md` / `owner-decisions.md`; research claims logged via `recon_kit.py` in `claims.md`; session/deployment state recorded with commit SHA and verified test outputs in `_bmad-output/memlog-aihot-current.md`. |

---

## 4. Security & Licensing Assessment

### 4.1 Licensing (`LICENSE` vs. `aihot/LICENSE`)
- **Repository-wide (`LICENSE:1-21`):** MIT License, Copyright (c) 2026 数字生命卡兹克. Permits adapting patterns/scripts with attribution.
- **`aihot/` Trap (`aihot/SKILL.md:43`, `aihot/README.md:110-115`):** MIT applies **only** to the 3 skill files (`SKILL.md`, `LICENSE`, `agents/openai.yaml`). Commercial use of `aihot.news` API/data is prohibited without written Virxact permission (`agent@virxact.com`). Do not reuse `aihot.news` endpoints or branding in `lavatti/AIHOT`.

### 4.2 Proof That `agent-cast` Does NOT Provide Real Read-Only Isolation
Confirmed directly in `agent-cast/cast.py` and `tests/test_agent_cast.py`:
1. `access_policy()` (`cast.py:514-525`) only prepends Chinese text `[运行约束] 只看不改...` to the prompt string (`compose_prompt`, `cast.py:611-621`).
2. `call_codex()` (`cast.py:932, 943`) hardcodes `sandbox = "workspace-write"` regardless of `write=False`.
3. `call_claude()` (`cast.py:990, 1011`) passes `--permission-mode bypassPermissions` (Windows) or `--permission-mode acceptEdits --settings '{"sandbox":{"enabled":true,"autoAllowBashIfSandboxed":true}}'` (POSIX) regardless of `write=False`.
4. `call_acp()` (`cast.py:1168-1176`) unconditionally approves every `session/request_permission` request (`test_agent_cast.py:570-582` even asserts `asked=allow,allow` for `rm -rf .` and `write · a.txt` in a read-only `ask` scene).
5. `call_agy()`, `call_zcode()`, `call_openclaw()` (`cast.py:988-1109`) pass no read-only sandbox flags at all.
6. Post-hoc `snapshot()`/`touched()` (`cast.py:656, 696`) only exits with code `3` *after* files are already modified (`test_agent_cast.py:551-568`) and cannot detect exfiltration, network calls, or writes outside `folder`.

### 4.3 Security Vectors Evaluated Across All 7 Skills
1. **Subprocess & shell execution:** `agent-cast` uses `shell=False` (`cast.py:846-856`) but passes `--ExecutionPolicy Bypass` for `.ps1` on Windows (`cast.py:770-786`); `storage-analyzer` uses `osascript`/`SHFileOperationW`/`gio`.
2. **Environment variables & credentials:** `agent-cast` inherits full `os.environ` (risking `DATABASE_URL`/tokens leaking into child CLIs) and executes even when `--env-file` has loose permissions (`cast.py:683-686`).
3. **Temp dirs & residual artifacts:** `agent-cast` leaves `delete=False` `cast-*.log` files in `/tmp` (`cast.py:1801, 1947`).
4. **Prompt injection:** `agent-cast` embeds raw `git diff HEAD` / untracked files directly into prompts (`cast.py:570-600`); `aihot` relies on remote `/api/v1/agent` instructions (`aihot/SKILL.md:12,16`); `storage-analyzer` trusts LLM-classified `analysis.json` paths (confused-deputy risk).
5. **Inter-agent recursion:** `AGENT_CAST_ACTIVE=1` (`cast.py:135, 2038-2039`) is trivially bypassed via `env -u AGENT_CAST_ACTIVE`.
6. **Sandbox escape encouragement:** `agent-cast/SKILL.md:7` explicitly tells the host agent to request leaving its sandbox.
7. **Supply chain (`aihot/install.sh`):** `curl | bash` pattern (`aihot/README.md:40`) with same-origin `manifest.sha256` (no GPG/cosign out-of-band signature).
8. **Telemetry (`aihot`):** Persistent `.aihot-actor-id` UUID sent in `User-Agent` unless `--no-actor` is passed (`aihot/install.sh:428-490`).
9. **Local HTTP server (`storage-analyzer/server.py`):** Mitigates DNS rebinding via `Host` check (`server.py:305`), session `TOKEN`, `HOME` scoping, anti-`.git`/symlink checks, and `\u003c` XSS escaping (`server.py:294`).
10. **CI / Actions quota risk (`validate.yml`):** `on: push` / `on: pull_request` 3-OS matrix directly violates AIHOT `AGENTS.md` §1 Free-tier Actions protection.

---

## 5. Prioritized Integration Backlog (`P0`, `P1`, `P2`)

### P0 — BMAD Governance & Quality Control Foundation
- **Story P0-1: Task 0 Baseline Check, Immutable AC & Anti-Cheating Gate**
  - **Scope:** `_bmad/custom/` overrides for `bmad-agent-po`, `bmad-build`, `bmad-tea` + `AGENTS.md` local-first gate.
  - **Acceptance Criteria:** Story template requires Task 0 runnable baseline commands + expected counts, frozen AC section, explicit no-`.skip`/no-SUT-mock constraint, and reverse-verification for silent-failure paths; `bmad-build` halts (`BLOCKED`) if Task 0 fails before edits.
  - **Test Evidence:** Dry-run sample story checklist + `AGENTS.md` local gate passes with `0` new skips.
- **Story P0-2: `STATES.md` Operational vs. Static Boundary Ledger**
  - **Scope:** New `_bmad-output/STATES.md` + 1–2 line pointer in `AGENTS.md` and `memlog-aihot-current.md`.
  - **Acceptance Criteria:** Classifies live stateful surfaces (Portainer `192.168.222.177:3080`, Postgres volumes, `lavatti/AIHOT:test-server`), shared core (`origin/main`), and stateless/static artifacts (`_bmad/`, `.agents/skills/`, fixtures).
  - **Test Evidence:** Path-check all references + `tests/architecture.test.ts` and `npm run test:i18n` green.

### P1 — Independent Review, Knowledge Sync & Evidence Rigor
- **Story P1-1: Advisory Second-Model Lens in `bmad-review`**
  - **Scope:** `_bmad/custom/` lens definition for `bmad-review` + isolated read-only wrapper invoking existing `codex`/LiteLLM (`3ec55e3`) on `/tmp` staged diff/doc with sanitized env.
  - **Acceptance Criteria:** Second model receives only staged diff + read-only prompt; zero file-edit or PASS/FAIL authority; outputs canonical `bmad-review` finding schema.
  - **Test Evidence:** Run `bmad-review` advisory lens on sample diff; confirm `git status` remains clean and findings render cleanly.
- **Story P1-2: Post-Milestone Doc & Knowledge Sync (`neat-freak` → `bmad-project-context`)**
  - **Scope:** `_bmad/custom/` `sync-matrix` checklist for `bmad-project-context`, read-only inventory script adapted from `neat-freak/scripts/audit-inventory.sh`, and `_bmad-output/memlog-aihot-current.md`.
  - **Acceptance Criteria:** Read-only inventory enumerates rule chains/symlinks/markdown; `sync-matrix` maps code/env/API/deployment changes to docs and requires old-slug grep; "live/deployed" claims cite SHA + verified output.
  - **Test Evidence:** Run inventory + old-slug grep on `AIHOT-productization` (`3ec55e3`); zero stale references in `AGENTS.md` and `memlog-aihot-current.md`.
- **Story P1-3: Standardized Verification Evidence & Reverse-Verification Protocol**
  - **Scope:** `_bmad/custom/` overrides for `bmad-tea` / `bmad-review` + verification report template in `_bmad-output/`.
  - **Acceptance Criteria:** Reports separate full vs. filtered/mocked runs without extrapolated counts; every new guard/policy includes at least one negative test proving fail-closed behavior.
  - **Test Evidence:** Audit `tests/admin-msp.test.ts` and `tests/architecture.test.ts` negative assertions (401/403/422/428).

### P2 — Research Enhancement & Skill Packaging
- **Story P2-1: `hv-analysis` Synthesis & PDF Export in `bmad-deep-recon`**
  - **Scope:** `_bmad/custom/` extension for `bmad-deep-recon` (`competitive`/`market` packs + `schema.json` gap checklist) + optional multilingual `md_to_pdf.py` helper.
  - **Acceptance Criteria:** Preserves `claims.md` firewall while adding Longitudinal, Cross-Sectional, and 3-Scenario Intersection sections; PDF export degrades gracefully if system libs are missing.
  - **Test Evidence:** Test recon run on sample topic verifying `claims.md` traceability.
- **Story P2-2: Skill Package Hygiene Validator & Optional `LabourLens` Public Read-Only Skill**
  - **Scope:** Repo-adapted `scripts/validate-package.py`; future `skills/labourlens/` (`SKILL.md`, `install.sh`, `manifest.sha256`) **deferred until Stage 4 LabourLens Domain Setup**.
  - **Acceptance Criteria:** Validator checks frontmatter, links, no `tests/`/`evals/` in shipped dirs, no `/Users/` or `/home/` leaks, and `manifest.sha256`; public skill enforces `GET`-only and prompt-injection guard.
  - **Test Evidence:** Pass/fail test on injected path leak.

---

## 6. Explicit `ADOPT / ADAPT / REJECT` Decision Table

| Skill (`khazix-skills` @ `d7d6b2b`) | Decision | Grounded Rationale |
|---|---|---|
| **`agent-cast`** | **ADAPT** (Advisory lens only; **REJECT** orchestrator & `work` scene) | Peer orchestrator with write-capable `work` scene and external config/state conflicts with BMAD lifecycle and `AGENTS.md` rules; lacks real isolation (`write=False` still runs `workspace-write`/`bypassPermissions`/`allow`). Adapt only the cross-model second-opinion pattern as a read-only advisory lens inside `bmad-review`. |
| **`leader`** | **ADAPT** (Core rigor into BMAD; **REJECT** `/goal` 4000-char format) | BMAD uses the structured ticket tree, not single-paste `/goal` prompts. Adapt Task 0 baseline check, immutable AC, anti-cheating bans, reverse verification, and stop conditions into `bmad-agent-po`, `bmad-build`, and `bmad-tea`. |
| **`neat-freak`** | **ADAPT** (Into `bmad-project-context` & `memlog`) | Standalone install duplicates `bmad-project-context` and bypasses its managed-block approval ledger. Adapt read-only `audit-inventory.sh`, `sync-matrix.md`, old-slug grep, truth hierarchy, and edit-in-place rules. |
| **`hv-analysis`** | **ADAPT** (Into `bmad-deep-recon`) | `bmad-deep-recon` already provides `claims.md` firewall and ticket integration. Adapt longitudinal/cross-sectional/3-scenario intersection synthesis, `schema.json` checklist, and optional `md_to_pdf.py` export. |
| **`aihot`** | **REJECT** (internal engine) / **ADAPT** (Stage 4 public skill pattern) | `AIHOT-productization` already implements `/api/v1/agent/*`, `/api/mcp`, and `/api/admin/mcp`. `aihot` skill points to `aihot.news` (Virxact) with commercial API restrictions. Reuse only its `SKILL.md` prompt-injection guard + `manifest.sha256` + `install.sh` pattern if `LabourLens` ships a public skill post-Stage 4. |
| **`storage-analyzer`** | **REJECT** | Desktop disk-cleanup utility outside AIHOT/BMAD scope; AIHOT already has stronger `Principal` + `admin_approvals` + `withIdempotency` server-side safety. Note only its per-item `done`-set principle for any future batch UI actions. |
| **`khazix-writer`** | **REJECT** | Coupled to Khazix's personal Chinese WeChat voice and punctuation bans; incompatible with `LabourLens` B2B/news tone and BMAD workflows. |
| **`STATES.md` & `validate-package.py`** | **ADOPT** (`STATES.md` at `P0`; `validate-package.py` at `P2`) | `STATES.md` eliminates agent confusion between static templates/fixtures and live runtime state; `validate-package.py` provides low-cost skill packaging hygiene. |
