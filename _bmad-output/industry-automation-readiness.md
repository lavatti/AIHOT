# Industry Management System (IMS) — Automation Readiness Audit

- **Repository / Branch:** `lavatti/AIHOT` (`test-server` @ `f9dbade`)
- **Core Distinction:** This audit separates **genuine end-to-end automation** (scheduled/event-driven execution with retries, observability, and audit) from **manual UI actions** and **stateless AI-generated recommendations**.

---

## 1. Existing Automation Infrastructure (Ready to Reuse)

| Primitive | Implementation | Evidence |
|---|---|---|
| **Cron Scheduler** | `22` engine schedules + `ServerModule.schedules` (`Scheduled`), recorded in `job_runs` | `apps/worker/src/schedules.ts`, `packages/backend/src/modules.ts` |
| **Persistent Job Queues** | `pg-boss` (`13` engine queues + `ModuleQueue<T>` via `defineQueue`) with retry & backoff | `packages/backend/src/jobs/queue.ts`, `packages/backend/src/modules.ts` |
| **Transactional Domain Hooks** | `EngineHooks` (`on.articlePublished`, `on.requestAnswered`, etc.) via `emit()` | `packages/backend/src/modules.ts` |
| **LLM Receipt & Budget Control** | `receipts`, `receipt_attempts`, `budgets`, `modelRoute()` with fallback & `ops.recover` auto-release | `database/migrations/0022_receipt_attempts_budgets.sql`, `packages/backend/src/editorial/models.ts`, `operations/recover.ts` |
| **Alerting & Health** | `collectFindings()` (`now`/`today`/`later`), `sourceHealth()`, `ops.alerts` every 10m | `packages/backend/src/operations/alerts.ts`, `sources/health.ts` |
| **Audit Trail** | `audit_log` with `actor`, `action`, `subject`, `reason`, `before`, `after`, `request_id` | `database/migrations/0004_admin_ops.sql`, `apps/api/src/routes/admin.ts` |

---

## 2. Process-by-Process Automation Assessment

### 2.1 Scheduled Industry Data Collection & Refresh — **OPERATIONAL (News Feeds)**
- **Existing implementation:** `sources.schedule` (`* * * * *`) locks due sources (`FOR UPDATE SKIP LOCKED`), enqueues `sources.fetch` / `sources.fetch-x`, `adaptIntervals()` (`25 4 * * *`) tunes polling cadence.
- **Required data & external deps:** `sources` rows, HTTP/RSS/JSON endpoints, optional SocialData/Dajiala/Jina keys.
- **Permissions / Approval:** Admin creates/enables sources via `/admin/sources` (`adminHandler` + CSRF); collection runs autonomously once `COLLECT_ENABLED=true`.
- **Failure / Retries / Audit:** Exponential backoff in `recordFetch()`, `fail_count >= 5` -> `health='failing'`, `fetch_runs` table, `ops.alerts` triggers at `>=50` & `>=15%` failing.
- **Production gap for IMS:** `industry/sources.json` still has AI feeds; no structured statistical API connectors (BLS, Eurostat SDMX, ILOSTAT, OECD).

### 2.2 Data Normalization, Validation & Deduplication — **OPERATIONAL (Articles/Events)**
- **Existing implementation:** `admitListing()`, `resolveMaterialIdentity()` (`identity_key`), `upsertMaterial()`, `events/group.ts` (Union-Find + `256d` INT8 embeddings + LLM gray-zone arbitration).
- **Triggers:** Automatic on `collectSource()` and `POST /api/ingest/items`.
- **Permissions / Approval:** Autonomous; manual override/detach/merge available in `/admin/content` (`audit_log` tracked).
- **Failure / Retries / Audit:** `grouping_decisions`, `grouping_receipt_id`, `ops.recover` sweeps ungrouped items.
- **Production gap for IMS:** Deduplicates *news articles/events*, not *companies, occupations, skills, or programs* (entity resolution for IMS master data does not exist).

### 2.3 Company & Stakeholder Profile Updates — **NOT IMPLEMENTED**
- **Existing implementation:** None (`sources.owner_entity_id` is a static string).
- **Target trigger & mechanism:** Cron (`ServerModule.schedules`) + event hook on ingested filings/news (`EngineHooks`).
- **Permissions / Approval:** Automated draft/enrichment allowed; **human approval (`admin` / `org_admin`) required** before overwriting verified organization profile fields (`pending_review` → `approved`).
- **Missing:** `organizations` & `stakeholders` tables, entity resolution, diff/approval queue, audit hooks.

### 2.4 Skills & Labour-Market Demand Analysis — **NOT IMPLEMENTED (Editorial Scoring Only)**
- **Existing implementation:** `analyzeArticle()` scores news attention (`0–100`) and tags topics (`skills-ai`, `hiring-trends`). This is **not** structured demand analysis.
- **Target trigger & mechanism:** `ModuleQueue` triggered after `analyzeArticle` / structured job-posting ingestion (`extractSkillDemand` LLM/parser step with Zod schema).
- **External deps:** Job-board feeds, statistical APIs, LLM provider (`MODEL_CALLS_ENABLED=true`).
- **Missing:** `skills`, `occupations`, `skill_demand_signals` tables, quantitative aggregation jobs, baseline validation benchmarks (`SelectBench`-style eval for skill extraction).

### 2.5 Detection of Emerging Skills & Occupations — **NOT IMPLEMENTED**
- **Existing implementation:** `events/hot.ts` detects trending *news stories* (48h window, 24h half-life).
- **Automation readiness:** High reuse potential — same time-decay / cohort anomaly pattern can run on `skill_demand_signals` via `ServerModule.schedules`.
- **Permissions / Approval:** Automated candidate detection → human analyst review before promoting into canonical `occupations`/`skills` registry.
- **Missing:** Canonical skill/occupation time-series tables and anomaly detector.

### 2.6 Identification of Competency Gaps — **NOT IMPLEMENTED**
- **Existing implementation:** None.
- **Target trigger & mechanism:** Scheduled comparison job (`industry_demand_skills` vs `program_curricula` / `org_workforce_skills`).
- **Missing:** Both sides of the equation (structured demand + structured workforce/program competency inventory).

### 2.7 Program Recommendations & Matching — **NOT IMPLEMENTED**
- **Existing implementation:** None (purely AI-assisted matching would be a **recommendation**, not full automation until paired with enrollment/approval state).
- **Permissions / Approval:** Must remain **human-in-the-loop** (advisor/org admin approves pathway assignment).
- **Missing:** `programs`, `program_skills`, `client_profiles`, matching engine, and approval workflow.

### 2.8 Progress & Outcome Monitoring — **NOT IMPLEMENTED**
- **Existing implementation:** Only pipeline run monitoring (`job_runs`, `fetch_runs`, `/admin/runs`).
- **Missing:** Program enrollment milestones, completion/placement events, outcome KPIs.

### 2.9 Notifications, Reports & Recurring Workflows — **OPERATIONAL (Editorial Reports & Webhooks)**
- **Existing implementation:** `reports.compose` (`0,30 * * * *`), `reports.notify` (`*/5 * * * *`), `notify.selected` queue, `deliveries` dedupe & `15m` stale detection (`ops.recover`), Feishu/DingTalk webhooks.
- **Important constraint:** `deliveries` in `unknown` state intentionally do **not** auto-retry (requires operator resolution via `POST /api/admin/deliveries/:id/resolve` to prevent duplicate broadcasts).
- **Production gap for IMS:** Needs industry-KPI report templates and tenant/role-targeted notification routing (currently global webhook targets in `notify_targets`).

### 2.10 AI-Assisted Industry Insights & Decision Support — **PARTIALLY OPERATIONAL**
- **Existing implementation:** `analyzeArticle()` (`Why it matters`), weekly/monthly LLM overviews grounded via `grounded()`, `storyDigests`, and read-only `/api/mcp` (`7` tools) + `/api/v1/agent/*`.
- **Production gap for IMS:** Grounded only in *news articles*; cannot query structured company, skill-demand, gap, or program tables until IMS modules expose `AgentAbility` tools via `ServerModule.agent.abilities`.
