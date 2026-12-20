# Дорожная карта реализации (Roadmap): Admin & IMS Platform и Admin/IMS MCP

- **Инициатива:** BMAD Stage 1 — LabourLens Administrative Management Platform
- **Роли:** John (PM), Sofia (PO — предлагаемая структура эпиков и историй), Amelia (Dev — оценка реализуемости, зависимостей и рисков)
- **Статус:** **Pending Owner Approval (Reviewed by BMAD)** (ревизия Stage 1 по пакету `OD-01..OD-08`; утверждённые тикеты создаются перед запуском `bmad-build` после sign-off владельца)
- **Базовый контекст:** `lavatti/AIHOT` (`test-server` @ `f9dbade`), [owner-decisions.md](./owner-decisions.md), [scope-and-boundaries.md](./scope-and-boundaries.md), [industry-target-architecture.md](../industry-target-architecture.md)

---

## Обзор этапов

| Этап | Название | Цель | Граница ответственности |
|---|---|---|---|
| **Stage 1** | **Discovery, Governance & Owner Decisions** | Согласовать архитектуру, политики безопасности и утвердить `OD-01..OD-08`. | Аналитика и документы. **Без** кода и данных LabourLens. |
| **Stage 2** | **Functional Implementation (Фазы 2A–2D)** | Реализовать **Фазу 2A (Admin MSP MVP: API + MCP + обязательный Admin UI минимум)**, а затем **2B (Multi-User RBAC/Tenancy)**, **2C (DB-таксономия)** и **2D (Управление модулями + `modules/ims-*`)** в отраслево-независимом виде. | Универсальная платформа (код, миграции, API, MCP, Admin UI, тесты). **Без** захардкоженных данных LabourLens. |
| **Stage 3** | **Full Testing & AI-Agent Proof of Readiness** | Пройти полный локальный gate (`AGENTS.md`), **8 обязательных негативных тестов безопасности**, настроить среду AI-агента и доказать готовность через `dry_run -> human approval -> retry с approval_id` и fail-closed `audit_log`. | Верификация платформы и настройка операторского/агентного контура. **Без** реализации DB-таксономии или модулей (они в Stage 2). |
| **Stage 4** | **LabourLens Domain Setup (строго отдельно)** | Развернуть и настроить предметную область **LabourLens** (очистка AI-сущностей, реальные источники рынка труда, таксономия, профессии/навыки, живой сбор и дайджесты на `test-server`). | Конфигурация и данные конкретной вертикали LabourLens поверх доказанной платформы Stage 2–3. |

---

## Stage 2: Functional Implementation (Фазы 2A–2D)

### Фаза 2A (MVP): Admin MSP MVP (API + `/api/admin/mcp` + обязательный Admin UI минимум)
*Закрывает полноценный операционный и контрольный контур как для ИИ-агента, так и для человека-оператора поверх существующего `/api/admin/*` при read-only таксономии (OD-05) и без управления модулями (OD-06).*

> **Minimal Vertical Slice (первый инкремент Фазы 2A для сборки и тестирования в первую очередь):**
> Общий `AdminService` + `Principal` (`Human` / `AI-Agent`) + `service_tokens` + fail-closed `audit_log` + `admin_approvals` (`approval_id`) + `Sources` + Admin UI (`/admin/iam/tokens`, `/admin/approvals`, `/admin/audit`) + Admin MCP (`POST /api/admin/mcp` + опциональный `stdio`-bridge) + автоматические тесты (демонстрирующие L1 draft source, L2 `dry_run -> approval -> retry`, отказ на L0/L3, мгновенный отзыв токена и `NEG-01..NEG-08`).
> Поверх этого среза реализуются остальные разделы Фазы 2A: **Overview**, **Settings**, **Runs / Recovery**, **Models / Budgets**, **Content**, **Notifications / Feedback**, **Read-Only Config**.

- **Epic E2-1: Транспорт, IAM (`service_tokens`) и fail-closed аудит (`OD-01`, `OD-02`, `OD-03`, `OD-07`)**
  - **S2-1.1 (`OD-02`, `OD-03`):** Таблица `service_tokens` (SHA-256 хеши, fine-grained скоупы, `expires_at` TTL, `revoked_at` мгновенный отзыв без рестарта, однократный показ секрета при создании, безопасный bootstrap) и аддитивный слой `Principal` со строгим разделением `Human` (`actor_type = 'human'`) vs `AI-Agent` (`actor_type = 'agent'`) и 100% обратной совместимостью с `ADMIN_PASSWORD` (`admin@local`).
  - **S2-1.2 (`OD-01`):** Гибридный транспорт Admin MCP: защищённый `POST /api/admin/mcp` (Streamable HTTP в `apps/api`, строго изолированный от публичного `POST /api/mcp`) + опциональный локальный `stdio`-bridge (тонкий прокси к HTTP, **без прямого доступа к БД**); TLS, отдельный rate limiting, поддержка VPN/IP allowlist.
  - **S2-1.3 (`OD-07`):** Усиленный append-only `audit_log` с защитой на уровне прав БД/триггера (`UPDATE`/`DELETE` запрещены для app-роли), опциональной hash-цепочкой (`prev_hash` -> `entry_hash` с честной моделью tamper-evidence), логированием отклонённых попыток (`result = 'rejected'`) и **fail-closed** откатом транзакции при сбое записи аудита на критических мутациях.

- **Epic E2-2: Жёсткая 4-уровневая политика (`L1/L2/L3/L0`), `Approvals` и базовые операции (`OD-04`)**
  - **S2-2.1 (Политика и `Approvals`):** Движок политики `L1` (read/preview/validate/draft), `L2` (канонический контракт `approval_id` в `admin_approvals`: `dry_run: true` → запись `pending_human` + `approval_id` + `diff` → human approval в `/admin/approvals` → повторный вызов с `approval_id`, проверкой `status === 'approved'`, `approved_at` TTL, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарной отметкой `used_at`; отказ `403`/`409`/`422` при replay/tampering/spoofing/self-approval), `L3` (human-only) и `L0` (запрещено для `actor_type = 'agent'`).
  - **S2-2.2 (Read / L1):** Инструменты и сервисы для `sources` (list/get/preview), `runs`, `models`, `budgets`, `content` (search/chain), `feedback`, `audit_log`, `alerts` (`collectFindings()`), `settings` и **read-only** конфигурации отрасли/таксономии (`GET /api/admin/config`).
  - **S2-2.3 (Операционные мутации L1/L2/L3):** `sources.create` (`enabled: false` draft — **L1**); `sources.update`, `sources.fetch_now` (SSRF, кулдаун, защита последнего `editorial`-источника), `models.switch`, `content.rerun` (1), одиночная модерация (`visibility`/`seo`/`override`/`detach`/`merge`), `ops.requeue_failed` (`<= 10`) и `ops.release_receipt` (`billed === false`) — **L2 (`dry_run` + `approval_id`)**; `sources.bulk_toggle`, `budgets.update`, `ops.requeue_failed > 10`, `ops.resolve_delivery` (`unknown` без авто-ретрая), `notify.toggle_target` и `feedback.erase` — **L3 (Human-Only)**.

- **Epic E2-3: Обязательный минимум Admin UI (Admin MSP MVP, `OD-08`)**
  - **S2-3.1 (Контрольные экраны MVP):** Реализация/доработка обязательных разделов в `apps/web`: **System Overview**, **Service Tokens & Revocation** (выпуск с однократным показом секрета, TTL, мгновенный отзыв), **Audit Viewer** (фильтры по `actor`, `actor_type`, `operation`, `result`, `request_id` и diff), **Approvals Queue** (просмотр заявок `pending_human` с `diff` и одобрение/отклонение человеком `approvals:decide`), **Settings**, **Runs / Recovery**.
  - **S2-3.2 (Операционные экраны MVP):** Поддержка и интеграция с общим сервисным слоем экранов **Sources**, **Models / Budgets**, **Content**, **Notifications / Feedback**, **Read-Only Config** (с соблюдением `useUiLocale()` / `useT()` и без снижения i18n baseline).

### Фаза 2B: Multi-User RBAC и изоляция тенантов (P0 фундамент IMS)
*Снимает ограничение single-admin (`admin@local`) поверх `Principal` из Фазы 2A.*

- **Epic E2-4: Мульти-тенантность и RBAC в ядре (`packages/backend`, `apps/api`)**
  - **S2-4.1:** Миграции `tenants`, `users`, `tenant_memberships` с ролями (`super_admin`, `industry_admin`, `org_admin`, `analyst`, `educator`, `client`) и `tenant_id` (nullable для legacy-совместимости при `MULTI_TENANT=false`).
  - **S2-4.2:** RBAC middleware, извлечение `tenant_id` / `organization_id` исключительно из сессии/токена, UI/API управления пользователями и ролями (L0 для агентов).

### Фаза 2C: Динамический реестр отраслей и версионируемая DB-таксономия (`OD-05`)
*Заменяет read-only ограничение Фазы 2A на управляемую версионируемую модель без хардкода отрасли.*

- **Epic E2-5: Реестр отраслей и DB-таксономия**
  - **S2-5.1:** Таблицы `config_sets` и `config_versions` (`draft -> validated -> published`), версионирование, откат, фолбэк на `industry/*` и JSON-экспорт/импорт для Git-бэкапа.
  - **S2-5.2:** Валидация целостности таксономии (`config.validate`), цикл `dry_run -> human approval (/admin/approvals) -> retry с approval_id` (L2/L3) при изменении таксономии/порогов и переключении отрасли, кэш-инвалидация между `api` и `worker`.

### Фаза 2D: Управление модулями (`OD-06`) и доменные модули IMS (`modules/ims-*`)
*Вынесено за пределы первого MVP согласно OD-06.*

- **Epic E2-6: Жизненный цикл и диагностика модулей (`OD-06`)**
  - **S2-6.1:** Статическая сборка `site/modules/` + runtime feature-flags в БД с обязательными preflight-проверками (миграции, зависимости, `draining` очередей `pg-boss`) и L3 (human-only) управлением переключением модулей.
- **Epic E2-7: `modules/ims-orgs` и `modules/ims-registry`**
  - **S2-7.1:** CRUD `organizations`, `stakeholders`, очередь верификации профилей (`pending_review` -> `approved`), справочники `occupations` (ESCO/O*NET/ISCO), `skills`, `occupation_skills`.
- **Epic E2-8: `modules/ims-intelligence` и `modules/ims-programs`**
  - **S2-8.1:** Таблицы `skill_demand_signals`, очереди `ims.extract-demand` (`receipts`/`budgets`), коннекторы `ims.sync-datasets` (BLS/Eurostat/ILOSTAT/OECD), `ims.compute-gaps`, `programs`/`initiatives`/`enrollments` с human-in-the-loop подтверждением и `ims.notify-digests`.

---

## Stage 3: Full Testing & AI-Agent Proof of Readiness

> **Граница Stage 3:** На данном этапе **не разрабатывается** новая функциональность (DB-таксономия и модули уже реализованы в Stage 2). Stage 3 целиком посвящён полному тестированию и доказательству готовности контура ИИ-агента и Admin UI.

- **Epic E3-1: Полная верификация платформы (Local-First Gate + 8 негативных тестов безопасности)**
  - **S3-1.1:** Прогон полного обязательного гейта локально (согласно `AGENTS.md`): `npm run typecheck`, `npm run test:i18n`, `npm run test:standalone`, `tests/architecture.test.ts`, сборка `@aihot/web` + Playwright `responsive-i18n-branding.spec.ts` (плюс Admin UI маршруты MVP), и полный backend-сьют на одноразовом RAM-Postgres (`postgres:17-alpine`, Node 22 `--import ./tests/databases.ts`).
  - **S3-1.2 (8 обязательных негативных тестов безопасности `NEG-01..NEG-08` + контракты REST API и MCP):**
    1. **NEG-01 (Token Revocation):** Запрос без токена, с невалидным/истёкшим или мгновенно отозванным в `/admin/iam/tokens` токеном → `401 Unauthorized` (`≤ 1` сек, без рестарта).
    2. **NEG-02 (Privilege Escalation):** Попытка `actor_type = 'agent'` вызвать L3 human-only, L0 (`iam.manage_token`), чужой `scope`/`tenant_id` или `self-confirm` L2-заявки → `403 Forbidden` + запись `rejected` в `audit_log`.
    3. **NEG-03 (Approval Replay):** Повторное использование одноразового `approval_id` после успешного выполнения (`used_at` уже проставлен) или по истечении `approved_at` TTL → `409 Conflict` / `403`.
    4. **NEG-04 (Parameter Tampering / Actor Spoofing after `dry_run`):** Подмена параметров (`params_hash`), `target_objects`, операции `action` или актора (`requester_actor !== ctx.actor`) при повторном вызове с `approval_id` после `dry_run` → `403`/`409`/`422`, БД не изменена.
    5. **NEG-05 (Prompt Injection):** Внешние статьи/`feedback` с adversarial-инструкциями не могут инициировать L2/L3 мутацию без human approval или раскрыть секреты (`SecretRedactor`); SSRF-векторы (`127.0.0.1`, `169.254.169.254`, приватные подсети) → `422`.
    6. **NEG-06 (`audit_log` Fail-Closed Rollback):** Сбой записи `audit_log` откатывает критическую мутацию (`ROLLBACK` → `500`); `UPDATE`/`DELETE` на `audit_log` запрещены на уровне БД.
    7. **NEG-07 (Idempotency Violation):** Повторный вызов с тем же `idempotency_key` или повторный перевод закрытого состояния (`delivery_resolve`, `receipt_release`) не создаёт дублей (`409` / детерминированный результат).
    8. **NEG-08 (Partial Execution Rollback):** Сбой на N-м элементе батчевой операции откатывает всю атомарную транзакцию (`ROLLBACK`), исключая частично применённое состояние.
    - **REST API Contract & MCP Contract:** Zod-валидация, структурированные `401/403/409/422` ответы без утечек и изоляция публичного `POST /api/mcp` (`0` админ-инструментов, везде `readOnlyHint: true`).
- **Epic E3-2: Настройка среды AI-агента и сквозное доказательство готовности**
  - **S3-2.1:** Выпуск `service_tokens` с минимальными fine-grained скоупами (секрет показан 1 раз), подключение MCP-клиента агента (через `POST /api/admin/mcp` или локальный `stdio`-bridge без прямого доступа к БД).
  - **S3-2.2:** Сквозной smoke-прогон: `L1` (`previewSource`) → `L2` (`dry_run: true` с получением `approval_id` + `diff` → одобрение человеком в `/admin/approvals` → повторный вызов с `approval_id` и атомарной отметкой `used_at`) → проверка записи в UI **Audit Viewer** (`actor_type = 'agent'`, `before`/`after`, `approval_ref`, `request_id`).
  - **Статус Stage 3 / 3.5 / 3.6 Phase C:** **PASS (Hardened)** — доказано реальным LLM-агентом `codex-cli 0.172.0` (`--oss --local-provider ollama`, `qwen2.5:7b-instruct` в изолированном `ollama/ollama:latest`, `scripts/stage36-phase-c-agent.mjs`, `13/13 PASS`) и усилено в цикле Hardening `E-S3.6-H` (единая транзакционность `runL2`/`withTx` во всех 13 L2-операциях, `50/50` PG17), отчёт: [stage-3-6-phase-c-agent-runtime-validation.md](./stage-3-6-phase-c-agent-runtime-validation.md).

---

## Stage 4: LabourLens Domain Setup (Строго отдельный этап)

> **Граница:** Stage 4 не содержит изменений архитектуры ядра. Вся настройка выполняется поверх готовой и доказанной платформы Stage 2–3.

- **Epic E4-1: Миграция конфигурации на чистый домен LabourLens**
  - **S4-1.1:** Удаление оставшихся AI-сущностей и категорийных слагов (`OpenAI`, `Anthropic`, `DeepSeek`, `Qwen`, `ai-models`, `ai-products`) и загрузка актуальной таксономии LabourLens.
  - **S4-1.2:** Замена AI-фидов в `industry/sources.json` на проверенные источники рынка труда (ILO, OECD, BLS, Eurostat, LinkedIn, Indeed и др.) с предварительным `previewSource`.
  - **S4-1.3:** Загрузка базовых справочников профессий и навыков LabourLens в `ims-registry` и тестовых организаций в `ims-orgs`.
  - **S4-1.4:** Запуск живого сбора, кластеризации событий, извлечения сигналов спроса и генерации первых дайджестов LabourLens на `test-server` (Portainer staging) с проверкой качества.

---

## Оценка реализуемости, зависимостей и рисков (Amelia — Developer Feasibility Notes)

| Аспект | Сложность | Зависимости и технические детали | Риски и меры снижения (Mitigation) |
|---|---|---|---|
| **Admin MSP MVP поверх `admin.ts` (Фаза 2A)** | **Средняя** | Сервисные функции (`createSource`, `previewSource`, `modelsOverview`, `updateBudget`, `searchContent` и др.) выделяются в `packages/backend`, а Zod-схемы — в `packages/contracts` для общего использования UI REST и `/api/admin/mcp`. | **Риск:** расхождение поведения и аудита между UI и MCP. **Мера:** единый сервисный слой с обязательным fail-closed `audit_log` wrapper. |
| **Обратная совместимость с Single-Admin (`MULTI_TENANT=false`)** | **Средняя** | Сейчас `admin_sessions` и `admin-auth.ts` завязаны на одного принципала `admin@local`. | **Риск:** поломка существующих `123` backend-тестов и UI-авторизации. **Мера:** аддитивный слой `Principal` (`admin@local -> super_admin`, `actor_type = 'human'`) при `MULTI_TENANT=false`. |
| **DB-таксономия vs статический `industry/` (Фаза 2C)** | **Средняя–Высокая** | Таблица `topics` удалена в `0045_drop_topics.sql`; `industry/*` импортируются напрямую в backend и `tests/architecture.test.ts`. | **Риск:** нарушение `tests/architecture.test.ts` или рассинхрон кэша в `apps/worker`. **Мера:** read-only в Фазе 2A; в Фазе 2C единый провайдер таксономии с версионированием в БД, фолбэком на `industry/*` и инвалидацией кэша. |
| **Изоляция `tenant_id` в существующих таблицах (Фаза 2B)** | **Высокая** | Таблицы `sources`, `articles`, `stories`, `publications`, `reports`, `notify_targets` не имеют `tenant_id`. | **Риск:** утечка данных организации в публичный `/api/mcp` или `/hot`. **Мера:** nullable `tenant_id` в Фазе 2B и обязательные DB-тесты на изоляцию. |
| **Инвариант `deliveries` (`unknown`) и `ops.recover`** | **Низкая (внимание к деталям)** | `deliveries` в статусе `unknown` намеренно не ретраятся автоматически. | **Риск:** дубли в чатах или двойной биллинг. **Мера:** `resolve_delivery` и спорные `release_receipt` строго в **L3 (Human Approval / Human-Only)** с явным решением и `reason`. |
| **Локальный CI-гейт на Node 22** | **Операционная особенность** | Хост работает на Node `v22.x`, тогда как CI использует Node `24` (`--test-global-setup`). | **Мера:** строго использовать схему из `AGENTS.md` с `docker` RAM-Postgres и `--import ./tests/databases.ts`, не использовать `git push` для отладки. |

---

## Proposed Future Backlog (Unapproved Research Output)

- **BMAD Governance & Quality Enhancement (`khazix-skills` @ `d7d6b2b` Research):** Unapproved candidate backlog (`P0-1`, `P0-2`, `P1-1`..`P1-3`, `P2-1`..`P2-2`) covering Task 0 baseline verification, `STATES.md` boundary ledger, advisory second-model review lens in `bmad-review`, post-milestone doc sync, and optional skill hygiene/PDF helpers is documented in [khazix-skills-bmad-research.md](../khazix-skills-bmad-research.md). **Status:** Proposed only; requires explicit Platform Owner directive before any implementation.

---

## Stage 2D Status & Next-Wave Decision (Updated 2026-12-20)

- **Completed Stage 2C (`OD-05`):** Dynamic DB taxonomy registry (`0299`–`0303`, `/admin/config`).
- **Completed Stage 2D Phase 1–3 + Epic E2D-4:**
  - `modules/labor-indices/` (`0304`–`0306`, `/indices`, MCP `get_labor_indices`).
  - `modules/country-intelligence/` (`0307`–`0309`, `/countries`, MCP `get_country_brief`).
  - `modules/data-api/` (`0310`–`0314`, `/developers`, `/admin/data-api`, `data:read` scope, atomic UTC monthly quota with `pg_advisory_xact_lock`, RPM sliding window, `429` + `Retry-After`, `error_count`, `GET /api/data/v1/usage`, full `audit_log`).
  - `modules/research-reports/` (`0315`–`0318`, `/reports`, `/reports/:slug`, `/en/reports*`, `/og/(en/)?research/:slug.png`, `/admin/research-reports`, grounded synthesis with `[C#]` validation & deterministic fallback, LinkedIn Share Kit, L2 `research_reports.publish`).
- **Full Audit & Decision:** See [stage-2d-next-wave-audit-and-data-api.md](./stage-2d-next-wave-audit-and-data-api.md). Next wave after live staging verification: `modules/industry-intelligence/` (Wave 2). `modules/personal-intelligence/` remains blocked until Stage 2B (`users`/RBAC/tenancy).
