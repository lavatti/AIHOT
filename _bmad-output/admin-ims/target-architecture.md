# Целевая архитектура: Административная платформа управления и Admin & IMS MCP

- **Роль:** Winston (System Architect)
- **Инициатива:** BMAD Stage 1 — Administrative Management Platform (Admin MSP) & Admin/IMS MCP
- **Базовая точка в коде:** `lavatti/AIHOT` (`AIHOT-productization/`, ветка `test-server`)
- **Статус:** Stage 1 (Design & Approval — архитектурная спецификация без правок кода)
- **Единая нумерация этапов:**
  - **Stage 1:** Design & Approval (проектирование и согласование архитектуры)
  - **Stage 2:** Implementation of Admin MSP (**единый контур Admin Web UI + Admin REST API + Admin MCP поверх `AdminService`**, не MCP-only):
    - **Phase 2A:** Core MSP + MCP MVP (`AdminService`, `POST /api/admin/mcp`, REST API + Admin UI MVP поверх существующих доменов, `service_tokens`, `admin_approvals`, расширенный `audit_log`)
    - **Phase 2B:** Multi-User RBAC & Tenancy (`users`, `tenants`, `tenant_memberships`)
    - **Phase 2C:** DB Config & Taxonomy (`Configuration Registry`, `config_sets`/`config_versions`, DB-таксономия и пороги)
    - **Phase 2D:** Module Management (`module_registry`, `ModuleManagementService`, `modules/ims-*` bridge)
  - **Stage 3:** Full Testing & Isolated AI-Agent Proof of Readiness
  - **Stage 4:** LabourLens Domain Setup (наполнение отраслевыми данными без правки ядра)

---

## 1. Разделение текущего и целевого состояний

### 1.1. Текущее состояние (Verified Baseline)
На основании инспекции кода в `AIHOT-productization/`:
1. **Публичный контур MCP (`apps/api/src/routes/mcp.ts`):**
   - Работает на `POST /api/mcp` как удалённый Streamable HTTP, **анонимный, stateless, строго read-only** (`ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }`).
   - Вызывает публичный слой чтения (`publication/agent.ts`, `publication/v1.ts`, `publication/stories.ts`, `publication/reports.ts`) и `AgentAbility` подключённых `ServerModule`.
2. **Административный HTTP-контур (`apps/api/src/routes/admin.ts`, `admin-auth.ts`):**
   - Защищён `adminHandler`: cookie-сессия `aihot_admin` (`sessionPrincipal()` в `packages/backend/src/admin/auth.ts`) + заголовок `x-csrf-token` на мутации.
   - Аутентификация — **single-admin** через `ADMIN_PASSWORD` (`PASSWORD_ADMIN = "admin@local"`, HMAC-SHA256 + `timingSafeEqual`, привязка сессии к `SESSION_SECRET`). В dev допускается `DEV_AUTH_ROLE=admin`.
   - Логика админки уже частично выделена в `packages/backend/src/admin/` (`sources.ts`, `content.ts`, `models.ts`, `settings.ts`, `runs.ts`, `feedback.ts`, `selectbench.ts`, `navigation.ts`) и `operations/recover.ts`, `events/corrections.ts`, `notify/deliver.ts`, `audit.ts`.
   - Пробел: часть валидации/парсинга остаётся в route-хендлерах `apps/api/src/routes/admin.ts` (например, `decodeImage`), нет слоя авторизации RBAC/Scopes, нет `dry_run` + подтверждения параметров, нет сервисных Bearer-токенов, нет управления конфигами/таксономией/модулями через API.
3. **Конфигурация и модули (`industry/`, `site/`, `packages/backend/src/modules.ts`):**
   - Конфигурация отрасли жёстко зашита в файлах репозитория (`industry/taxonomy.ts`, `industry/topics.json`, `industry/selection.ts`, `site/site.ts`). Таблица `topics` была удалена в `0045_drop_topics.sql`.
   - Модули (`ServerModule`, `WebModule`) подключаются статически при сборке через `site/modules/server.ts`. Нет runtime-реестра состояния/конфигурации модулей в БД.

### 1.2. Целевое состояние (Target Architecture)
Платформа разделяется на **три чётких архитектурных уровня** с единым внутренним сервисным ядром:

```text
+-----------------------------------------------------------------------------------+
| УРОВЕНЬ 1: Клиенты и точки входа (Transport & Presentation Layer)                 |
|  - Admin Web UI (apps/web /admin/*)  -> Cookie + CSRF -> /api/admin/*             |
|  - Admin REST API (apps/api /api/admin/*) -> Cookie+CSRF ИЛИ Bearer + Scope       |
|  - Admin & IMS MCP (apps/api /api/admin/mcp) -> Streamable HTTP + Bearer + Scope  |
|  - Public MCP (apps/api /api/mcp) -> АНОНИМНЫЙ READ-ONLY (строго изолирован!)     |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| УРОВЕНЬ 2: Единый шлюз безопасности, контекста и аудита (Control Plane Gateway)   |
|  - Principal Resolver (SessionCookie | ServiceBearerToken | DevAdmin)             |
|  - RBAC & Scope Enforcer (domain:action + tenant/industry/org boundary)           |
|  - Policy & Autonomy Gate (L1 / L2 Dry-Run->Human Approval->Retry with approval_id / L3 / L0) |
|  - Audit & Redaction Interceptor (Fail-Closed, request_id, actor_type, before/after)  |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| УРОВЕНЬ 3: Внутренние административные сервисы (Internal Administration Services) |
|  packages/backend/src/admin-services/ (AdminService Layer)                        |
|  - SourcesService     - ContentModerationService  - ModelsBudgetService           |
|  - ConfigRegistrySvc  - ModuleManagementService   - OpsRecoveryService            |
|  - SettingsService    - FeedbackService           - ApprovalsService              |
|  - IamService         - ImsDomainBridgeService    - AuditQueryService             |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| Хранилище и исполнение: PostgreSQL (RLS/scoping, audit_log, config_versions),     |
| pg-boss (очереди/расписания), ServerModule hooks                                  |
+-----------------------------------------------------------------------------------+
```

---

## 2. Обоснование 3-уровневой архитектуры: почему общие внутренние сервисы обязательны

Если логика управления реализуется отдельно для `apps/api/src/routes/admin.ts` и отдельно для MCP-инструментов в `apps/api/src/routes/admin-mcp.ts`, возникают 4 критических дефекта:
1. **Расхождение правил валидации и безопасности (Security Drift):** Например, ограничение batch-размера, проверка SSRF при создании источника, защита от отключения всех источников или проверка совместимости `vision`-модели (`capabilityAcceptsModel`) могут быть реализованы в HTTP-роуте, но забыты в MCP-инструменте (или наоборот).
2. **Пропуски в `audit_log` и `Conflict` (409):** В коде уже используется паттерн транзакционного аудита (`audit(..., { db: tx })`) и оптимистичной блокировки (`Conflict`). Дублирование бизнес-транзакций между REST и MCP неизбежно приведёт к мутациям без `before`/`after` или без проверки конфликтов версий.
3. **Неконсистентный `dry_run` и `approval_id`:** Механизм расчёта diff (`dry_run`) и валидации заявки `admin_approvals` (`approval_id`) должен опираться на **ту же** бизнес-функцию, которая выполняет реальную мутацию, иначе `dry_run` покажет один diff, а повторный вызов с `approval_id` сделает другое.
4. **Высокая стоимость тестирования:** Вместо тестирования одного `AdminService` с переданным `PrincipalContext` пришлось бы поддерживать два параллельных набора интеграционных тестов для идентичной бизнес-логики.

**Архитектурный инвариант:**
> Ни один HTTP-маршрут `/api/admin/*` и ни один MCP-tool в `/api/admin/mcp` **не содержит** SQL-запросов, бизнес-правил или прямых вызовов `audit()`. Оба транспорта выступают тонкими адаптерами (парсинг транспорта → `PrincipalContext` → вызов метода `AdminService` → форматирование ответа HTTP Problem Details или MCP `structuredContent`).

---

## 3. Иерархия слоёв конфигурации (5 уровней)

Для поддержки перехода от single-industry (`LabourLens`) к универсальной мультиотраслевой платформе конфигурация разделяется на 5 строго упорядоченных слоёв (переопределение сверху вниз запрещено для защитных инвариантов, разрешено для доменных параметров):

| Уровень | Область действия | Примеры параметров | Где хранится | Кто управляет |
|---|---|---|---|---|
| **1. Global (Platform)** | Весь инстанс платформы | `ADMIN_PASSWORD`, `SESSION_SECRET`, ключи провайдеров LLM, SSRF-политика, максимальные лимиты rate-limit, `MULTI_TENANT` flag | `.env` / Secret Manager + `config_sets` (`scope = 'global'`) | `super_admin` (секреты только через env/vault, не через MCP!) |
| **2. Module (Capability)** | Подключённый модуль `modules/<name>` | `enabled`, feature-флаги модуля, расписание cron-задач модуля, допустимые `sourceUses`, квоты очередей | `module_registry` + `config_sets`/`config_versions` (`namespace = 'module:<name>'`) | `super_admin` / `platform_operator` |
| **3. Industry (Vertical)** | Конкретная отрасль (например, `labour-market`, `fintech`) | Таксономия (`categories`, `topics`, `tags`, `synonyms`), сущности, пороги отбора (`SELECTION.thresholds`), промпт-пакеты, отраслевые источники | `config_sets` / `config_versions` (`scope = 'industry'`, `industry_id`) | `industry_admin` / AI-агент (в рамках Autonomy Policy) |
| **4. Organization (Tenant/Org)** | Конкретная компания/организация внутри отрасли | Приватные источники, корпоративные словари/навыки, каналы уведомлений (`notify_targets` org-scope), лимиты API/LLM организации | `config_sets` (`scope = 'organization'`, `organization_id`) | `org_admin` (только в границах своей организации) |
| **5. User / Agent** | Пользователь или AI-агент | Язык интерфейса (`uiLocale`: `ru`/`en`/`zh`), часовой пояс, персональные фильтры, привязанные скоупы сервисного токена | `service_tokens` (Phase 2A) / `users`, `tenants`, `tenant_memberships` (Phase 2B) | Сам пользователь / `super_admin` (для токенов) |

### Правило разрешения конфликтов слоёв
- **Безопасность и бюджеты (Ceiling Rule):** Глобальные лимиты (`Global`) и лимиты модуля (`Module`) задают **верхнюю границу**, которую уровни `Industry` и `Organization` могут только сужать, но не расширять.
- **Доменные правила (Specificity Rule):** Настройки таксономии, порогов и промптов разрешаются по приоритету `Organization -> Industry -> Platform Default`.
- **Изоляция секретов:** Секреты (API-ключи LLM, вебхуки с токенами, `SESSION_SECRET`) хранятся **только** на уровне `Global` (env/secret store) или в зашифрованном секретном хранилище с доступом по `config_ref`; через Admin API и Admin MCP отдаются только маскированные ссылки (`****abcd`).
