# Industry Management System (IMS) — Full Capability Audit

- **Repository:** `lavatti/AIHOT` (`AIHOT-productization`)
- **Branch / HEAD:** `test-server` @ `f9dbade`
- **Audit Scope:** Full-stack inspection of `database/migrations/`, `packages/contracts/`, `packages/backend/`, `apps/api/`, `apps/worker/`, `apps/web/`, `industry/`, `site/`, `modules/`, and `tests/`.

---

## 1. Executive Conclusion

**No — a complete Industry Management System (IMS) does NOT exist today.**

The platform (`AIHOT` / `LabourLens`) is currently an **AI-curated news, event-clustering, and periodic digest engine** with a single-admin operational back office. It does **not** manage individual clients/learners, companies/organizations as structured entities, occupations, competency frameworks, skills demand records, educational programs, or multi-tenant/multi-industry workspaces.

What **does** exist is a strong operational foundation that an IMS can build on without rewriting the core:
- A PostgreSQL + `pg-boss` background job & cron scheduler (`22` cron jobs, `13` queues, `job_runs`, `receipts`, `audit_log`).
- Multi-source ingestion (`rss`, `web_list`, `json_list`, `x_search`, `mp_account`, `POST /api/ingest/items`).
- An LLM processing pipeline (`prefilter` → `score` → `understand` / `structure` / `summarize` → `translate`) with model overrides, fallback routing, and cost budgets.
- Event clustering (`stories`, `facts`, `hot_rankings`), periodic digests (`daily`, `weekly`, `monthly`), webhook delivery (`notify_targets`), and anonymous read-only API/MCP/RSS surfaces.
- A clean plugin architecture (`modules/<name>/`) supporting isolated migrations, `ServerModule` HTTP/cron/queue/MCP sockets, and `WebModule` public/gray/admin routes.

---

## 2. Current Product Model (Verified Entities & Boundaries)

| Concept | Actual Representation in Code / DB | Exists as Structured Entity? | Evidence |
|---|---|---|---|
| **Individual users & clients** | Only `admin_users` (`id`, `email`, `display_name`, `last_login_at`) and `admin_sessions` for single-password admin login (`PASSWORD_ADMIN = "admin@local"`). Anonymous feedback in `feedback`. | **No** (no end-user, learner, or client accounts) | `database/migrations/0004_admin_ops.sql`, `packages/backend/src/admin/auth.ts` |
| **Companies & organizations** | String labels only: `sources.owner_entity_id` (text, no FK), `analyses.subjects` (`text[]`), `industry/topics.json` `company`-group topics (`ilo`, `oecd`, `bls`, `eurostat`, `linkedin`, `indeed`), and AI-era `ENTITIES` in `industry/taxonomy.ts`. | **No** (no `companies` or `organizations` table) | `database/migrations/0001_core.sql`, `industry/topics.json`, `industry/taxonomy.ts` |
| **Industries & industry categories** | Single-industry deployment config (`SITE.subject = "Labour Market"`). `CATEGORIES` (`6` keys in `industry/taxonomy.ts` mapped via `industry/english.ts`: `ai-models` → `Hiring`, `ai-products` → `Compensation`, `industry` → `Policy`, `paper` → `Research`, `tip` → `Remote`, `opinion` → `Skills`). `topics` DB table was **dropped** in `0045_drop_topics.sql`; topics live in static `industry/topics.json`. | **Partial / Single-tenant** (one static industry pack per deployment; no `industries` table) | `site/site.ts`, `industry/taxonomy.ts`, `industry/english.ts`, `database/migrations/0045_drop_topics.sql` |
| **Professional roles, occupations & skills** | Only topic/tag strings (`skills-ai` topic, `Reskilling` tag) and `GROUPING_PACK` in `industry/taxonomy.ts`. | **No** | `industry/topics.json`, `industry/english.ts` |
| **Employers & industry stakeholders** | Absent as managed entities (`sources` represent media/institution feeds, not employer profiles). | **No** | `database/migrations/0001_core.sql` |
| **Experts, mentors & educational providers** | Absent (`articles.author` is a plain text byline from scraped news). | **No** | `database/migrations/0001_core.sql` |
| **Programs, initiatives & development pathways** | Absent. | **No** | — |
| **Relationships between entities** | Content graph only: `sources` → `articles` → `analyses` → `publications`; `stories` ↔ `facts` ↔ `fact_articles` ↔ `articles`; `stories` ↔ `story_links`; `reports` ↔ `report_revisions`. | **Content graph only** | `database/migrations/0001_core.sql`, `0002_events_reports.sql` |

---

## 3. Domain-by-Domain Audit (12 IMS Domains)

### 3.1 Industry Registry and Taxonomy — **Implemented Partially**
- **What exists:** `industry/topics.json` (`11` LabourLens topics across `company`, `field`, `genre`), `industry/english.ts` (`CATEGORY_EN`, `TOPIC_EN`, `TOPIC_GROUP_EN`), `industry/taxonomy.ts` (`CATEGORIES`, `TAG_SYNONYMS`, `ENTITIES`), `industry/selection.ts` (`SELECTION`).
- **Gaps:** Single static industry per deployment; `industry/taxonomy.ts` still contains legacy AI entities (`OpenAI`, `Anthropic`, `DeepSeek`, `Qwen`) and `ai-models` / `ai-products` slugs; `topics` DB table was dropped (`0045_drop_topics.sql`), so taxonomy cannot be managed dynamically per tenant/industry via API/UI.

### 3.2 Company and Organization Management — **Missing**
- **What exists:** `sources.owner_entity_id` (plain text, unlinked), `topics.json` `company`-group entries (`ilo`, `oecd`, `bls`, `eurostat`, `linkedin`, `indeed`), `analyses.subjects` (`text[]`).
- **Gaps:** No `organizations` or `companies` table, no org profiles, headcount/sector metadata, verification status, or CRUD APIs/admin views.

### 3.3 Industry Stakeholders and Relationships — **Missing**
- **What exists:** None beyond content source ownership (`sources.owner_entity_id`) and article mentions (`packages/contracts/src/mentions.ts`).
- **Gaps:** No stakeholder registry (employers, regulators, unions, educators, mentors) and no relationship graph linking stakeholders to industries, occupations, or programs.

### 3.4 Occupations, Roles and Competency Frameworks — **Missing**
- **What exists:** None.
- **Gaps:** No occupation codes (e.g., ISCO/O*NET/ESCO), role hierarchies, or competency framework tables/APIs.

### 3.5 Skills Demand and Workforce Needs — **Missing** (News Signal Only)
- **What exists:** News articles tagged with `skills-ai` / `hiring-trends` / `compensation` and scored for editorial attention (`analyses.score`).
- **Gaps:** No structured extraction of skill demand counts, salary bands, vacancy trends, or employer skill-need records.

### 3.6 Education, Training and Professional Development Programs — **Missing**
- **What exists:** None.
- **Gaps:** No course/program catalog, provider registry, curriculum mapping, or learner enrollment/completion tracking.

### 3.7 Industry Projects and Initiatives — **Missing**
- **What exists:** None (`stories` represent news event timelines, not managed projects).
- **Gaps:** No initiative/project entities, milestones, budgets, or participant assignments.

### 3.8 Employer and Talent Ecosystem Management — **Missing**
- **What exists:** None.
- **Gaps:** No employer portals, talent pools, matching workflows, or placement tracking.

### 3.9 Industry Analytics, KPIs and Reporting — **Implemented Partially** (Editorial/Content KPIs Only)
- **What exists:** `reports` (`daily`, `weekly`, `monthly` via `packages/backend/src/reports/compose.ts`), `hot_rankings` / `story_heat_hourly` (`packages/backend/src/events/hot.ts`), `GET /api/site/stats`, `GET /api/admin/runs` (pipeline/cost/receipt metrics), `GET /api/admin/models` (LLM usage & `selectbench_runs`).
- **Gaps:** Analytics measure **news volume, heat, and LLM pipeline cost**, not industry workforce KPIs (skill shortages, program outcomes, employer hiring velocity, competency gap closure).

### 3.10 Industry Intelligence, Trends and Forecasting — **Implemented Partially** (News Trend Clustering)
- **What exists:** Automated ingestion, LLM scoring/summarization (`packages/backend/src/editorial/analyze.ts`), semantic clustering (`packages/backend/src/events/group.ts` using `embeddings` + `ActiveEditorialIndex`), continuously updated story digests (`events/digest.ts`), `/hot`, `/stories`, `/api/mcp`, `/llms.txt`.
- **Gaps:** No time-series forecasting, structured labour-market indicator ingestion (e.g., BLS/Eurostat APIs into numeric tables), or predictive skill/demand modeling; `industry/sources.json` still contains AI seed feeds rather than LabourLens feeds.

### 3.11 Governance, Access Control and Audit Trails — **Implemented Partially** (Single-Admin Only)
- **What exists:** Strong single-admin security: `ADMIN_PASSWORD` HMAC + `timingSafeEqual`, `admin_sessions` bound to `SESSION_SECRET`, CSRF header (`x-csrf-token`), rate-limited login (`10`/IP/15m), `audit_log` recording `actor`, `action`, `subject`, `reason`, `before`, `after`, `request_id` (`packages/backend/src/admin/auth.ts`, `apps/api/src/routes/admin.ts`). Module admin/preview isolation (`previewHandler`, `adminPageHandler`).
- **Gaps:** **No multi-tenant isolation, no RBAC, no end-user/org/industry-manager roles.** Every admin shares the single `admin@local` password principal (`role` column was dropped in `0051_drop_unused_state.sql`).

### 3.12 Integrations and External Data Ingestion — **Implemented and Operational** (Content/News Feeds)
- **What exists:**
  - `6` source kinds (`rss`, `web_list`, `json_list`, `x_search`, `mp_account`, `external`), adaptive scheduling (`sources.schedule`, `sources.adapt-intervals`), conditional HTTP (`ETag`/`Last-Modified`), SSRF/private-network guards, `POST /api/ingest/items` (Bearer token + rate limit).
  - Outbound: `notify_targets` (`feishu-*`, `dingtalk-content-main`), RSS/Atom (`/feed*.xml`), REST `/api/v1/*`, Agent Markdown `/api/v1/agent/*`, Streamable HTTP MCP `/api/mcp`, IndexNow/Baidu Push, `llms.txt`.
- **Gaps:** No connectors for structured labour-market APIs/datasets (ILOSTAT, BLS, Eurostat SDMX, OECD, LMS/HRIS) or bi-directional CRM/webhook sync for organizations/programs.

---

## 4. Architecture & Data Model Assessment (Multi-Industry & Multi-Org Readiness)

| Dimension | Current State & Assessment | Architectural Risk |
|---|---|---|
| **Tenant & Org Isolation** | Single-tenant (`1` DB, `1` `SITE`, `1` `industry/` pack, `1` admin password). No `tenant_id` or `organization_id` column on any table. | **Critical (P0):** Cannot isolate multiple client organizations or industries in one deployment without schema + auth extensions. |
| **Industry vs Client Permissions** | Binary: public anonymous read-only vs full single-admin (`adminHandler`). `ModulePage.admin` / `ModulePage.gray` exist for read-only extension (`adminPageHandler`, `previewHandler`). | **Critical (P0):** No role scoping (`industry_admin`, `org_admin`, `analyst`, `educator`, `client`). |
| **Data Ownership & Sharing** | All `publications` are globally public (or `withdrawn`); `isolated` sources only restrict editorial clustering/MCP leakage. | **High (P1):** Private org/client records cannot safely coexist with public intelligence without row-level/tenant scoping. |
| **Taxonomy Extensibility** | Static TypeScript/JSON files (`industry/`). Changing taxonomy requires code edit + rebuild. | **High (P1):** Multi-industry IMS requires DB-backed taxonomy/frameworks versioned per industry. |
| **Event-Driven & Scheduled Processing** | `pg-boss` (`13` queues) + `22` cron jobs + `ServerModule.on` hooks (`EngineHooks` inside DB transactions) + `ModuleQueue<T>`. | **Low risk / Strength:** Already modular and transactional; ready to host IMS workflows via `modules/`. |
| **API Boundaries** | Clean Fastify API (`apps/api`) + React Router SSR (`apps/web`) + `packages/contracts` shared types + `ModuleDeclaration.apiPaths`. | **Low risk / Strength:** Clean separation; `routes.ts` and `app.ts` mount module routes cleanly. |
| **Data Provenance, Freshness & Quality** | `articles` keeps `source_id`, `identity_key`, `revision`, `article_revisions`, `fetch_runs`, `sourceHealth()`. | **Low risk / Strength:** Strong provenance pattern reusable for IMS entity updates. |
| **Security, Privacy & Audit** | `audit_log` (`before`/`after` JSONB), `admin_sessions` HMAC binding, CSRF, SSRF guards, no PII tables except optional `feedback.email`. | **Medium (P0 for PII):** Adding client/learner/mentor data requires encryption-at-rest/PII retention policies and RBAC. |
| **Scalability & Monitoring** | `job_runs`, `receipts` (cost/usage tracking), `budgets`, `ops.alerts`, `ops.retention`, `GET /api/health`. | **Low risk / Strength:** Production-grade observability for worker/LLM pipelines. |

---

## 5. Validation & Testing Evidence

Executed locally on `test-server` (`f9dbade`) during this audit:
- `npm run typecheck` — **PASS** (`packages/contracts`, `packages/backend`, `apps/api`, `apps/worker`, `tests`, `modules`, `@aihot/web`).
- `npm run test:i18n` — **PASS** (`13/13` tests, `RU_REVIEW_STATUS = "owner-approved"`).
- `npm run test:standalone` — **PASS** (`412` pass, `6` skipped, `0` fail).
- `tests/architecture.test.ts` (env vars, web font sizes, reader-facing text, static imports) — **PASS** (`4/4`).
- `modules/` currently contains only `modules/tsconfig.json`; `site/modules/{index,server,web}.ts` all export `[]` (no runtime IMS modules are connected).
- Note: Full PostgreSQL backend suite (`123` `tests/*.test.ts`) was not re-executed in this read-only audit (requires disposable Postgres container per `AGENTS.md`).
