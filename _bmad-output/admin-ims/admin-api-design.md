# Проектирование Admin API и слоя внутренних сервисов (`AdminService`)

- **Роль:** Winston (System Architect)
- **Связанный документ:** [target-architecture.md](./target-architecture.md)
- **Источник текущего состояния:** `apps/api/src/routes/admin.ts`, `apps/api/src/routes/admin-auth.ts`, `packages/backend/src/admin/*`
- **Покрытие этапов (Stage 2):** Единый слой `AdminService` обслуживает **все три канала одновременно — Admin Web UI, Admin REST API и Admin MCP** (Phase 2A = Core MSP + MCP + `admin_approvals` + `service_tokens` + Admin UI MVP; Phase 2B = Multi-User RBAC & Tenancy; Phase 2C = DB Config & Taxonomy; Phase 2D = Module Management & `modules/ims-*`).

---

## 1. Инвентаризация существующих `/api/admin/*` эндпоинтов

На текущий момент в `apps/api/src/routes/admin.ts` и `admin-auth.ts` зарегистрированы следующие маршруты:

| Домен | Метод и путь | Текущий обработчик в `backend` | Авторизация сейчас | Целевой сервис (`AdminService`) | Необходимый Scope |
|---|---|---|---|---|---|
| **Auth/Me** | `GET /api/admin/me` | `adminHandler` inline | Session / Dev | `IamService.whoAmI()` | Любой аутентифицированный админ |
| **Auth/Preview** | `GET /api/admin/preview`, `/page-access` | `previewPrincipal`, `adminPagePrincipal` | Cookie / Module | `IamService.resolvePreviewer()` | `preview:read` / `admin_page:read` |
| **Sources** | `GET /api/admin/sources` | `admin/sources.ts:listSources` | `adminHandler` | `SourcesService.list()` | `sources:read` |
| **Sources** | `POST /api/admin/sources` | `admin/sources.ts:createSource` | Session + CSRF | `SourcesService.create()` | `sources:write` |
| **Sources** | `POST /api/admin/sources/preview` | `admin/sources.ts:previewSource` | Session + CSRF | `SourcesService.preview()` | `sources:read` (dry-run) |
| **Sources** | `GET /api/admin/sources/:id` | `admin/sources.ts:sourceDetail` | `adminHandler` | `SourcesService.get()` | `sources:read` |
| **Sources** | `PATCH /api/admin/sources/:id` | `admin/sources.ts:updateSource` | Session + CSRF | `SourcesService.update()` | `sources:write` |
| **Sources** | `POST /api/admin/sources/:id/preview` | `admin/sources.ts:previewStoredSource` | Session + CSRF | `SourcesService.previewStored()` | `sources:read` |
| **Sources** | `POST /api/admin/sources/:id/fetch` | `admin/sources.ts:fetchNow` | Session + CSRF | `SourcesService.triggerFetch()` | `sources:run` |
| **Content** | `GET /api/admin/content`, `/:id` | `admin/content.ts:searchContent`, `contentChain` | `adminHandler` | `ContentModerationService.search/getChain()` | `content:read` |
| **Content** | `POST /api/admin/content/:id/visibility` | `admin/content.ts:setVisibility` | Session + CSRF | `ContentModerationService.setVisibility()` | `content:moderate` |
| **Content** | `POST /api/admin/content/:id/seo` | `admin/content.ts:setSeoIndexed` | Session + CSRF | `ContentModerationService.setSeo()` | `content:moderate` |
| **Content** | `POST /api/admin/content/:id/override` | `admin/content.ts:overrideFields` | Session + CSRF | `ContentModerationService.override()` | `content:moderate` |
| **Content** | `POST /api/admin/content/:id/rerun` | `admin/content.ts:rerun` | Session + CSRF | `ContentModerationService.rerun()` | `content:rerun` |
| **Content** | `POST /api/admin/content/:id/detach` | `events/corrections.ts:detachFromFact` | Session + CSRF | `ContentModerationService.detach()` | `content:moderate` |
| **Content** | `POST /api/admin/stories/merge` | `events/corrections.ts:mergeStories` | Session + CSRF | `ContentModerationService.mergeStories()` | `content:moderate` |
| **Feedback** | `GET /api/admin/feedback`, `/:id/screenshot` | `admin/feedback.ts` | `adminHandler` | `FeedbackService.list/screenshot()` | `feedback:read` |
| **Feedback** | `PATCH /api/admin/feedback/:id`, `POST .../erase` | `admin/feedback.ts` | Session + CSRF | `FeedbackService.update/erase()` | `feedback:write` |
| **Feedback** | `POST /api/admin/feedback-bans`, `DELETE .../:hash` | `admin/feedback.ts` | Session + CSRF | `FeedbackService.ban/unban()` | `feedback:write` |
| **Runs/Ops** | `GET /api/admin/runs` | `admin/runs.ts:runsOverview` | `adminHandler` | `OpsRecoveryService.runsOverview()` | `ops:read` |
| **Runs/Ops** | `POST /api/admin/receipts/:id/release` | `operations/recover.ts:releaseReceipt` | Session + CSRF | `OpsRecoveryService.releaseReceipt()` | `ops:recover` |
| **Runs/Ops** | `POST /api/admin/deliveries/:id/resolve` | `notify/deliver.ts:resolveDelivery` | Session + CSRF | `OpsRecoveryService.resolveDelivery()` | `ops:recover` |
| **Runs/Ops** | `POST /api/admin/processing/requeue` | `admin/runs.ts:requeueFailedArticles` | Session + CSRF | `OpsRecoveryService.requeueFailed()` | `ops:recover` |
| **Settings** | `GET /api/admin/settings` | `admin/settings.ts:settingsOverview` | `adminHandler` | `SettingsService.overview()` | `settings:read` |
| **Settings** | `POST /api/admin/settings/contact-qr` | `admin/settings.ts:replaceContactQr` | Session + CSRF | `SettingsService.replaceQr()` | `settings:write` |
| **Settings** | `POST /api/admin/notify-targets/:key` | `admin/settings.ts:setTargetEnabled` | Session + CSRF | `SettingsService.toggleNotifyTarget()` | `notify:write` |
| **Settings** | `PUT /api/admin/budgets/:service` | `admin/settings.ts:updateBudget` | Session + CSRF | `ModelsBudgetService.updateBudget()` | `budgets:write` |
| **Models** | `GET /api/admin/models` | `admin/models.ts:modelsOverview` | `adminHandler` | `ModelsBudgetService.overview()` | `models:read` |
| **Models** | `POST /api/admin/models/:capability` | `admin/models.ts:switchModel` | Session + CSRF | `ModelsBudgetService.switchModel()` | `models:write` |
| **Eval** | `GET /api/admin/selectbench`, `/:id`, `POST .../import` | `admin/selectbench.ts` | `adminHandler` | `ModelsBudgetService.selectBench*()` | `models:read` / `models:write` |
| **Nav/Audit** | `GET /api/admin/nav-counts`, `GET /api/admin/audit` | `admin/navigation.ts`, `audit.ts` | `adminHandler` | `OpsRecoveryService.navCounts()`, `AuditQueryService.list()` | `ops:read` / `audit:read` |

---

## 2. Новые группы Admin API (для Platform, Configuration, Modules, IAM, Approval)

Для закрытия всех требований Administrative Management Platform и IMS добавляются следующие группы маршрутов под `/api/admin/*`:

| Домен | Новые эндпоинты | Назначение | Необходимый Scope |
|---|---|---|---|
| **IAM & Tokens** | `GET/POST /api/admin/service-tokens`, `POST /api/admin/service-tokens/:id/rotate`, `DELETE /api/admin/service-tokens/:id` (Phase 2A); `GET/POST /api/admin/users`, `GET/POST /api/admin/tenants` (Phase 2B) | Управление сервисными Bearer-токенами (`service_tokens`) в Phase 2A и пользователями/тенантами (`users`/`tenants`/`tenant_memberships`) в Phase 2B | `iam:read`, `iam:manage` |
| **Config Registry** | `GET /api/admin/configs`, `GET /api/admin/configs/:namespace`, `POST /api/admin/configs/:namespace/validate`, `POST /api/admin/configs/:namespace/diff`, `PUT /api/admin/configs/:namespace`, `POST /api/admin/configs/:namespace/rollback`, `GET /api/admin/configs/export`, `POST /api/admin/configs/import` | Универсальный реестр конфигов/таксономии/порогов/правил с версионированием и откатом | `config:read`, `config:write`, `taxonomy:write` |
| **Modules** | `GET /api/admin/modules`, `GET /api/admin/modules/:name`, `PATCH /api/admin/modules/:name/config`, `POST /api/admin/modules/:name/toggle` | Реестр модулей, health, зависимости, конфигурация, безопасное включение/отключение | `modules:read`, `modules:write` |
| **System Overview** | `GET /api/admin/overview`, `GET /api/admin/alerts` | Агрегированный снимок здоровья системы (процессы, очереди, источники, бюджеты, алерты `collectFindings`) | `ops:read` |
| **Approvals** | `GET /api/admin/approvals/pending`, `POST /api/admin/approvals/:id/approve`, `POST /api/admin/approvals/:id/reject` | Механизм `dry_run: true` (возвращает `approval_id`) + human approval queue в `/admin/approvals` (`admin_approvals`) | Зависит от операции + `approvals:decide` |
| **IMS Bridge** | `GET/POST/PATCH /api/admin/ims/industries`, `/orgs`, `/occupations`, `/skills`, `/programs` | Единый админ-фасад над `modules/ims-*` (только при активном соответствующем модуле) | `ims:read`, `ims:write` |

---

## 3. Контракт слоя `AdminService` (`packages/backend/src/admin-services/`)

### 3.1. Общая сигнатура контекста вызова
Каждый метод `AdminService` принимает единый объект `AdminContext`:

```typescript
export interface AdminContext {
  principal: AdminPrincipalV2; // userId | serviceTokenId, actorType: 'human' | 'agent' | 'system'
  actor: string;               // Напр. "admin:1" или "mcp:labourlens-ops:tok_9f2a"
  scopes: ReadonlySet<string>; // Вычисленные scopes из роли + токена
  tenantScope?: {
    industryId?: string;
    organizationId?: string;
  };
  requestId: string;           // Обязательный correlation ID (UUIDv7)
  idempotencyKey?: string;     // Для мутаций (особенно через MCP)
  dryRun?: boolean;            // Если true — транзакция не коммитится, возвращается diff (и approval_id для L2)
  approvalId?: string;         // Для L2-операций после одобрения человеком в /admin/approvals
}
```

### 3.2. Унифицированный конвейер выполнения внутри `AdminService`
1. **Authorize:** Проверка `requireScope(ctx, requiredScope)` и границ `tenantScope` (выбрасывает `ForbiddenError` -> `403`).
2. **Validate:** Валидация входного DTO через Zod (выбрасывает `ValidationError` -> `400/422`).
3. **Idempotency Check:** Если передан `idempotencyKey` и операция мутирующая — проверка в таблице `admin_idempotency_keys` (возвращает сохранённый результат при повторе или `409 Conflict` при несовпадении hash аргументов).
4. **Dry-Run / Diff Calculation:** Чтение `before`, вычисление `after` и `impactSummary`. Если `ctx.dryRun === true`, возвращается `DryRunResult` без записи в доменные таблицы (для L2-операций агента создаётся заявка `pending_human` в `admin_approvals` и возвращается `approval_id`).
5. **Autonomy & Approval Gate:** Проверка матрицы L1/L2/L3/L0: L3 и L0 технически блокируются для `actor_type = 'agent'` (`403`, запись в `audit_log` с `result = 'rejected'`). Для L2 проверяется `ctx.approvalId` в `admin_approvals`: `status === 'approved'`, `requester_actor === ctx.actor`, совпадение `params_hash`, актуальность TTL `approved_at`, `used_at IS NULL` (одобряет **отдельный человек** с `approvals:decide` в `/admin/approvals`, либо UI исполняет операцию напрямую).
6. **Transactional Execute + Fail-Closed Audit:** Внутри `sql.begin(async (tx) => ...)`:
   - Оптимистичная проверка версии (`Conflict` -> `409`).
   - Выполнение доменной мутации (и атомарная отметка `used_at = now()` в `admin_approvals`, если передан `approvalId`).
   - Обязательная запись в `audit_log` (`actor_type`, `action`, `subject`, `before`, `after`, `reason`, `request_id`, `result`, `approval_ref`, опциональная/конфигурируемая `prev_hash`/`entry_hash`) по правилу **fail-closed**: при невозможности записать аудит транзакция полностью откатывается.
   - Сохранение `idempotencyKey` (если задан).

### 3.3. Обратная совместимость
- Существующие веб-страницы `/admin/*` продолжают работать через `/api/admin/*` с cookie `aihot_admin` и `x-csrf-token`.
- Когда `adminHandler` аутентифицирует пользователя по cookie (включая `ADMIN_PASSWORD` single-admin режим), `PrincipalResolver` автоматически назначает ему роль `super_admin` (все scopes).
- Bearer-токены принимаются **только** на `/api/admin/*` и `/api/admin/mcp` (и **не** требуют CSRF-заголовка, так как не используют браузерные cookies).
