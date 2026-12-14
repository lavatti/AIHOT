# Target Industry Management System (IMS) — Architecture & Roadmap

- **Repository / Branch:** `lavatti/AIHOT` (`test-server` @ `f9dbade`)
- **Design Principle:** Reuse the existing `PostgreSQL + pg-boss + Fastify + React Router + modules/<name>/` platform. Do **not** rewrite the core news/digest/MCP engine; extend it cleanly through `modules/` and minimal, backwards-compatible core auth/tenancy primitives.

---

## 1. Architectural Strategy: Core vs `modules/`

1. **Keep in Core (`packages/backend`, `apps/api`, `apps/web`):**
   - Existing news collection, LLM analysis, event clustering, digests, RSS/MCP, and `audit_log` / `receipts` / `job_runs`.
   - **Minimal Core Upgrade (P0):** Multi-user & RBAC authentication (`users`, `roles`, `tenant_memberships`) replacing the single `PASSWORD_ADMIN = "admin@local"` assumption while keeping backward-compatible single-admin mode when `MULTI_TENANT` is disabled.
2. **Build as Modular Domain Packages (`modules/ims-*` registered in `site/modules/`):**
   - `modules/ims-registry/` — Industries, DB-backed taxonomy, occupations (ESCO/O*NET/ISCO), and canonical skills/competencies.
   - `modules/ims-orgs/` — Organizations, employers, educators, mentors, stakeholders, and entity relationships.
   - `modules/ims-intelligence/` — Structured labour-market dataset connectors (BLS/Eurostat/ILOSTAT), LLM skill-demand extraction from news, emerging-skill detection, and competency-gap computation.
   - `modules/ims-programs/` — Training/development programs, initiatives, projects, pathways, matching, and outcome tracking.

---

## 2. Core Entities & Relationships (Target Data Model)

```text
tenants (or workspaces)
  ├── industries (id, slug, name, parent_id, config)
  ├── users (id, email, display_name, status)
  │     └── memberships (user_id, tenant_id, organization_id?, role: super_admin|industry_admin|org_admin|analyst|educator|client)
  ├── organizations (id, tenant_id, industry_id, kind: employer|educator|institution|regulator|union, name, domain, verified_at)
  │     └── stakeholders (id, organization_id, user_id?, role_type, metadata)
  ├── occupations (id, industry_id, code, title, framework: ESCO|ONET|ISCO)
  ├── skills (id, industry_id, slug, name, category)
  │     └── occupation_skills (occupation_id, skill_id, importance, target_level)
  ├── skill_demand_signals (id, industry_id, skill_id, occupation_id?, organization_id?, source_article_id?, signal_type, value, period_start, period_end, confidence)
  ├── programs (id, tenant_id, industry_id, provider_org_id, title, status, duration, delivery_mode)
  │     ├── program_skills (program_id, skill_id, target_level)
  │     └── enrollments (id, program_id, user_id, organization_id?, status, progress_pct, outcome, completed_at)
  └── initiatives (id, tenant_id, industry_id, lead_org_id, title, status, milestones jsonb, kpis jsonb)
```

- **Linkage to Existing Core:** `skill_demand_signals.source_article_id` references `articles(id)` (`ON DELETE SET NULL`), preserving full provenance from scraped news/reports to structured IMS metrics.

---

## 3. Required APIs, Dashboards & Automation Services

### APIs (mounted via `ServerModule.http` + `ModuleDeclaration.apiPaths`)
- `/api/ims/industries/*` — Industry & taxonomy/framework CRUD (scoped by role).
- `/api/ims/orgs/*` — Organization & stakeholder directory, verification workflow.
- `/api/ims/skills/*` & `/api/ims/occupations/*` — Demand signals, emerging skills, competency gap queries.
- `/api/ims/programs/*` & `/api/ims/initiatives/*` — Program catalog, recommendations, enrollments, outcomes.
- `/api/v1/agent/ims/*` + `ServerModule.agent.abilities` — Read-only MCP tools (`ims_get_skill_demand`, `ims_get_gaps`, `ims_list_programs`) respecting tenant/public visibility boundaries.

### Dashboards & Management Views (`ModulePage` in `WebModule`)
- **Public / Industry Portal (`/tracker`, `/skills`, `/programs`):** Public labour-market skill trends, top in-demand skills, and approved public training pathways.
- **Org / Employer Workspace (`/workspace/*` with RBAC):** Organization profile, workforce skill needs, program enrollments, and initiative milestones.
- **Industry Admin Console (`/admin/ims/*` via `ModulePage.admin`):** Taxonomy/framework editor, stakeholder verification queue, AI-extracted demand review queue, and industry KPI dashboard.

### Automation Services (`ServerModule.schedules` + `ModuleQueue` + `EngineHooks`)
1. **`ims.extract-demand` (`EngineHooks.on.articlePublished` / `ModuleQueue`):** Extracts structured `(occupation, skill, signal_type, region)` records from selected LabourLens articles using Zod-validated LLM calls + `receipts` cost tracking.
2. **`ims.sync-datasets` (`Scheduled` daily):** Pulls structured labour statistics from ILOSTAT/BLS/Eurostat APIs into `skill_demand_signals`.
3. **`ims.compute-gaps` (`Scheduled` daily):** Aggregates demand vs program/workforce supply and flags emerging skills/gaps for human analyst approval.
4. **`ims.notify-digests` (`Scheduled` weekly):** Sends role-targeted industry KPI and gap digests.

---

## 4. Governance, RBAC & Integration Boundaries

- **Roles:** `super_admin` (platform), `industry_admin` (manages industry taxonomy, verification, public intelligence), `org_admin` (manages own organization, workforce needs, enrollments), `analyst` (reviews AI-extracted signals & publishes KPIs), `educator` (manages programs), `client` (end-user learner/participant).
- **Isolation:** Every tenant-scoped query requires `tenant_id` (and `organization_id` for org-private data) derived from the authenticated session, never from untrusted request bodies.
- **Auditability:** All state-changing IMS mutations write to `audit_log` (`actor`, `action`, `subject`, `before`, `after`, `request_id`).

---

## 5. Phased Implementation Plan

| Phase | Scope | Deliverables | Exit Criteria |
|---|---|---|---|
| **Phase 0: LabourLens Core Readiness** | Replace remaining AI-era `taxonomy.ts` / `sources.json` with LabourLens data & validate live collection on staging | Clean `industry/taxonomy.ts`, LabourLens seed/live sources, green local gate | Live LabourLens articles, stories, and daily digest running cleanly on `test-server` |
| **Phase 1: Identity, RBAC & Multi-Org Foundation (P0)** | Multi-user auth, RBAC middleware, `tenants`, `industries`, `organizations`, `stakeholders` | Core auth/RBAC upgrade + `modules/ims-registry` + `modules/ims-orgs` + migrations | Tenant/org isolation verified by DB tests; admin & org roles enforced |
| **Phase 2: Skills Demand & Structured Intelligence (P1)** | `occupations`, `skills`, `skill_demand_signals`, structured dataset connectors, `ims.extract-demand` queue, analyst approval UI | `modules/ims-intelligence` + MCP read tools + E2E tests | Automated extraction + human review producing live skill-demand dashboards |
| **Phase 3: Programs, Initiatives & Gap Matching (P1–P2)** | `programs`, `enrollments`, `initiatives`, competency-gap engine, recommendation + approval workflow, industry KPI reports | `modules/ims-programs` + KPI digests + full Playwright & DB test coverage | End-to-end industry management from signal → gap → program → outcome |
