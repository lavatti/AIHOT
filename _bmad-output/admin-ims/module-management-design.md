# Проектирование управления модулями (`ModuleManagementService`)

- **Роль:** Winston (System Architect)
- **Этап внедрения:** **Stage 2 — Phase 2D (Module Management)**
- **Референс в коде:** `packages/backend/src/modules.ts` (`ServerModule`, `Scheduled`, `ModuleQueue`, `EngineHooks`, `AgentAbility`), `site/modules/server.ts`

---

## 1. Архитектурное ограничение безопасности

В текущей архитектуре (`modules.ts`) модули подключаются статически на этапе сборки/старта (`site/modules/server.ts`), а их поведение может управляться предикатами вроде `Scheduled.when?: () => boolean`.

**Жёсткий инвариант безопасности:**
> AI-агент и Admin API **НИКОГДА** не могут загружать произвольный код, устанавливать npm-пакеты, указывать произвольные пути `import()` или выполнять shell-команды. Управление модулями распространяется **только** на предварительно скомпилированные и зарегистрированные в коде модули (`installedModules` из `site/modules/`).

---

## 2. Реестр модулей (`module_registry`)

Платформа синхронизирует статически скомпилированный список `ServerModule[]` с таблицей `module_registry` при старте `api` и `worker`:

```sql
module_registry (
  name            text PRIMARY KEY,       -- напр. 'ims-registry', 'ims-intelligence'
  display_name    text NOT NULL,
  version         text NOT NULL,          -- из манифеста модуля
  enabled         boolean NOT NULL DEFAULT false,
  dependencies    text[] NOT NULL DEFAULT '{}', -- список имён модулей-зависимостей
  capabilities    jsonb NOT NULL DEFAULT '{}',  -- какие сокеты объявлены: http, schedules, queues, agentAbilities
  health_status   text NOT NULL DEFAULT 'unknown', -- 'healthy' | 'degraded' | 'disabled' | 'error'
  health_detail   text NULL,
  updated_at      timestamptz NOT NULL DEFAULT now()
)
```

---

## 3. Функции `ModuleManagementService`

### 3.1. Инспекция (`modules.list` / `GET /api/admin/modules`)
Возвращает для каждого скомпилированного модуля:
- Статус (`enabled`, `compiled: true`),
- Зависимости (`dependencies`) и проверку их удовлетворённости,
- Агрегированный **Health Check**:
  - Состояние cron-задач модуля из `job_runs` (ошибки за последние 24ч),
  - Состояние очередей `ModuleQueue` в `pgboss.job` (backlog, failed),
  - Статус последнего `start()` hook.
- Подключённые `AgentAbility`, `SourceUse`, и ссылку на `config` namespace (`module:<name>`).

### 3.2. Конфигурация модуля (`PATCH /api/admin/modules/:name/config`)
- Каждый модуль может декларировать опциональную Zod-схему `configSchema` в `ServerModule`.
- Конфигурация хранится в общем `Configuration Registry` под namespace `module:<name>` с версионированием, `dry_run`, `diff` и `rollback`.
- Секреты модуля (если требуются) не хранятся в `config_sets`/`config_versions` — туда передаются только имена ссылок на env/vault.

### 3.3. Безопасное включение / отключение (`modules.toggle` / `POST /api/admin/modules/:name/toggle`)
Относится к классу **Dangerous (L3 — Human-Only, заблокировано для AI-агентов; выполняется только человеком через Admin UI/API)**:
1. **Проверка зависимостей при включении (`enabled = true`):**
   - Нельзя включить модуль, если хотя бы одна его зависимость (`dependencies`) отключена или отсутствует в `installedModules` -> `409 Conflict`.
2. **Проверка обратных зависимостей при отключении (`enabled = false`):**
   - Нельзя отключить модуль, пока от него зависит другой **активный** модуль (либо требуется явный каскадный список и human approval) -> `409 Conflict`.
3. **Runtime-эффект без перезагрузки процесса (или управляемый reload):**
   - HTTP-маршруты модуля оборачиваются в guard `requireModuleEnabled(module.name)` -> при отключении возвращают `503 Module Disabled` / `404`.
   - Cron-задачи (`Scheduled.when`) и воркеры очередей проверяют `isModuleEnabled(name)` перед выполнением.
   - Публичные `AgentAbility` в `POST /api/mcp` и `llms.txt` автоматически скрываются при отключении модуля.
   - Все изменения фиксируются в `audit_log` (`module.toggle`).
