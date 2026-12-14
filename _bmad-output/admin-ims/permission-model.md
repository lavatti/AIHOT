# Модель прав доступа: RBAC, Scopes и обратная совместимость

- **Роль:** Winston (System Architect)
- **Связанные документы:** [target-architecture.md](./target-architecture.md), [authentication-and-token-security.md](./authentication-and-token-security.md)

---

## 1. Принципы модели авторизации

1. **Жёсткое разделение субъектов: Human vs AI-Agent (`actor_type`):**
   - **Человек (`actor_type = 'human'`):** интерактивный оператор (`ADMIN_PASSWORD` в Phase 2A или `users` в Phase 2B), аутентифицируемый через cookie + CSRF. Может обладать ролями `super_admin`, `platform_operator`, `industry_admin`, `org_admin`, `analyst` и выполнять операции L3 (включая `approvals:decide`).
   - **AI-агент (`actor_type = 'agent'`):** неинтерактивный субъект с сервисным токеном (`service_tokens`), аутентифицируемый только через Bearer-токен. **Сервисным токенам AI-агентов НИКОГДА не выдаются человеческие привилегии** (`super_admin`, `approvals:decide`, `iam:manage`, `modules:write`, `budgets:write`, `feedback:erase`, `sources:bulk`, `notify:write`) — такие scopes и L3/L0-операции технически блокируются для `actor_type = 'agent'` на уровне `PrincipalResolver` и `AdminService`.
   - **Системный контекст (`actor_type = 'system'`):** внутренние воркеры/cron и dev-режим.
2. **Двухслойная авторизация (RBAC + Fine-grained Scopes):**
   - **Роль (RBAC)** определяет максимальный потолок прав субъекта и его границы видимости (`tenantScope`: `global`, `industry_id`, `organization_id`).
   - **Scopes (`domain:action`)** определяют точный набор разрешённых операций для конкретного токена или сессии. Эффективные права вычисляются как **пересечение** прав роли, скоупов токена и ограничений `actor_type`:
     $$\text{EffectiveScopes} = \text{RoleScopes}(\text{role}) \cap \text{TokenScopes}(\text{token}) \cap \text{SubjectPolicy}(\text{actor\_type})$$
3. **Принцип наименьших привилегий (Least Privilege):** AI-агент получает сервисный аккаунт с минимально необходимыми scopes (например, только для чтения, создания черновиков и подготовки L2-заявок), без права прямого подтверждения или управления доступом.
4. **Запрет эскалации привилегий:** Ни один пользователь и ни один AI-агент не может создать или обновить токен со scopes, которых нет у него самого, и не может назначить себе роль выше собственной.

---

## 2. Матрица ролей (RBAC)

| Роль | Допустимый `actor_type` | Область действия | Типовой носитель | Разрешённые домены | Запрещено по умолчанию |
|---|---|---|---|---|---|
| `super_admin` | **Только `human`** | Global | Владелец платформы / `ADMIN_PASSWORD` | Все (`*`), включая `iam:manage`, `modules:write`, `budgets:write`, `approvals:decide` | Запрещено выдавать `actor_type = 'agent'` |
| `platform_operator` | **Только `human`** | Global | DevOps / SRE (человек) | `ops:*`, `sources:*`, `models:read/write`, `settings:read`, `audit:read`, `modules:read`, `approvals:decide` | `iam:manage`, `feedback:erase` |
| `industry_admin` | **Только `human`** | `industry_id` | Администратор вертикали (напр., LabourLens) | `sources:*`, `taxonomy:write`, `config:read/write` (свой industry), `content:*`, `ims:read/write`, `models:read`, `approvals:decide` | Глобальные настройки, чужие отрасли, `iam:manage`, `modules:write` |
| `org_admin` | **Только `human`** | `organization_id` | Администратор организации-клиента | `ims:read/write` (своя организация), `sources:read/write` (org-scoped), `config:read/write` (org-scope) | Чужие организации, глобальная таксономия, `models:*`, `budgets:*`, `ops:*` |
| `analyst` | `human` | `industry_id` | Редактор / Аналитик | `content:read/moderate/rerun`, `sources:read`, `ims:read`, `ims:draft`, `models:read`, `feedback:read` | `sources:write`, `budgets:write`, `iam:manage`, `modules:*`, `config:write` |
| `mcp_read_agent` | `agent` | `industry_id` / Global | Read-only AI-агент мониторинга | `*:read` (`ops:read`, `sources:read`, `content:read`, `models:read`, `config:read`, `audit:read`, `ims:read`) | **Любые** write/dangerous/L2/L3/L0 операции |
| `mcp_config_agent` | `agent` | `industry_id` | Агент настройки отрасли (Stage 2 MVP) | `*:read` + `sources:write`, `sources:run`, `config:write`, `taxonomy:write`, `content:rerun`, `ims:draft` (L2 только через human approval) | **Все L3/L0:** `iam:manage`, `approvals:decide`, `budgets:write`, `modules:write`, `feedback:erase`, `sources:bulk`, `notify:write` |

---

## 3. Каталог Fine-Grained Scopes (`domain:action`)

| Scope | Операции | Класс риска |
|---|---|---|
| `ops:read` | `ops.overview`, `ops.runs_list`, `GET /api/admin/runs`, `/nav-counts`, `/alerts` | Read |
| `ops:recover` | `ops.requeue_failed`, `ops.release_receipt`, `ops.resolve_delivery` | Write / Dangerous |
| `sources:read` | `sources.list`, `sources.get`, `sources.preview` | Read |
| `sources:write` | `sources.create`, `sources.update` | Write |
| `sources:bulk` | `sources.bulk_toggle` (требуется в паре с `sources:write`) | Dangerous |
| `sources:run` | `sources.fetch_now` | Write |
| `content:read` | `content.search`, `content.get_chain` | Read |
| `content:moderate` | `content.moderate` (`visibility`, `seo`, `override`), `events.correct` | Write |
| `content:rerun` | `content.rerun` | Write |
| `models:read` | `models.overview`, `selectbench` read | Read |
| `models:write` | `models.switch`, `selectbench.import` | Write |
| `budgets:write` | `budgets.update` (`PUT /api/admin/budgets/:service`) | Dangerous |
| `settings:read` / `settings:write` | `settings.overview` / `contact-qr` | Read / Write |
| `notify:write` | `notify.toggle_target` | Dangerous |
| `config:read` / `config:write` | `config.get`, `config.diff`, `config.validate` / `config.apply`, `config.rollback` | Read / Write-Dangerous |
| `taxonomy:write` | Изменение `taxonomy` namespace (категории, темы, теги, сущности) | Write |
| `modules:read` / `modules:write` | `modules.list` / `modules.toggle`, изменение конфига модуля (`config_sets`/`config_versions`, namespace `module:<name>`) | Read / Dangerous |
| `ims:read` / `ims:draft` / `ims:write` | Чтение IMS / создание черновиков (`pending_review`) / публикация и верификация | Read / Write |
| `feedback:read` / `feedback:write` / `feedback:erase` | Просмотр / статусы и баны / безвозвратное удаление PII | Read / Write / Dangerous |
| `audit:read` | `audit.list` (`GET /api/admin/audit`) | Read |
| `approvals:decide` | Подтверждение/отклонение заявок в `admin_approvals` (только человек!) | Dangerous |
| `iam:read` / `iam:manage` | Просмотр / управление пользователями, сервисными аккаунтами и токенами | Read / Dangerous |

---

## 4. Разделение обязанностей (Separation of Duties, SoD)

1. **Самоподтверждение запрещено:** Аккаунт (включая AI-агента), инициировавший заявку в `admin_approvals` для L2-операции, **не может** сам вызвать `POST /api/admin/approvals/:id/approve` (даже если бы имел такой scope). Подтверждение критических операций требует другого субъекта (`actor_type = 'human'`, `approvals:decide`).
2. **Разделение `iam:manage` и `ops/config` для AI-агентов:** Сервисные аккаунты AI-агентов не должны совмещать `iam:manage` с правами изменения конфигурации или бюджетов — управление токенами агента остаётся за человеком (`super_admin`).
3. **Разделение `approvals:decide` и автоматизации:** Scope `approvals:decide` технически запрещён к выдаче токенам с `actor_type = 'agent'`.

---

## 5. Обратная совместимость с режимом `ADMIN_PASSWORD` (Single-Admin)

Согласно `packages/backend/src/admin/auth.ts`, сейчас платформа работает с единственным администратором `PASSWORD_ADMIN = "admin@local"`, авторизующимся по `ADMIN_PASSWORD` (или `DEV_AUTH_ROLE=admin` в dev).

Чтобы не сломать существующие деплои (`test-server`, open-source инсталляции без `MULTI_TENANT`):
1. **Cookie-сессия `aihot_admin` сохраняется без изменений** для веб-админки `/admin/*`.
2. При успешной проверке `sessionPrincipal()` (или `devPrincipal()` в dev) для `admin@local` формируется `AdminPrincipalV2` с:
   - `role = 'super_admin'`,
   - `actorType = p.dev ? 'system' : 'human'`,
   - `scopes = ALL_SCOPES`,
   - `tenantScope = { global: true }`.
3. Все существующие роуты `/api/admin/*` продолжают работать с cookie + `x-csrf-token` без единой правки в фронтенде.
4. **Табличная IAM/RBAC-модель активируется поэтапно и аддитивно:**
   - **Phase 2A:** таблица `service_tokens` (с `actor_label`, `role`, `scopes`, `tenant_scope`, `token_prefix`, `token_hash`, `expires_at`, `revoked_at`, `last_used_at`) для Admin MCP (`/api/admin/mcp`) и программного `/api/admin/*` — сразу через Bearer-токены (даже если в UI всё ещё используется single-admin `ADMIN_PASSWORD`).
   - **Phase 2B:** таблицы `users`, `tenants`, `tenant_memberships` для multi-user режима и мультитенантности в веб-админке.
