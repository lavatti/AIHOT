# Политика аудита, Dry-Run Diff и подтверждения операций

- **Роль:** Winston (System Architect)
- **Референс в коде:** `packages/backend/src/audit.ts`, `database/migrations/0004_admin_ops.sql`

---

## 1. Расширение `audit_log` (Tamper-Evident Audit Trail)

### 1.1. Текущая схема и её ограничения
Сейчас в `audit.ts` записываются: `actor`, `action`, `subject`, `reason`, `before`, `after`, `request_id`, `created_at`.
Для безопасной работы автономных AI-агентов и соответствия требованиям Stage 1 таблица `audit_log` расширяется (обратно-совместимой миграцией с `DEFAULT`/nullable полями для старых строк):

| Поле | Тип | Назначение | Пример |
|---|---|---|---|
| `actor` | `text NOT NULL` | Идентификатор субъекта | `admin:1` или `mcp:labourlens-ops:tok_9f2a` |
| `actor_type` | `text NOT NULL` | Тип субъекта | `human` \| `agent` \| `system` |
| `action` | `text NOT NULL` | Существующее поле: каноническое имя операции (`domain.action`) | `sources.update`, `budgets.update` |
| `subject` | `text` | Существующее поле: целевой ресурс (`type:id`) | `source:42`, `config:taxonomy:labour-market` |
| `before` | `jsonb` | Снимок состояния **до** мутации (после `SecretRedactor`) | `{"enabled": true, "interval_minutes": 30}` |
| `after` | `jsonb` | Снимок состояния **после** мутации (после `SecretRedactor`) | `{"enabled": false, "interval_minutes": 30}` |
| `reason` | `text` | Обоснование от оператора или AI-агента | `"Pause failing RSS feed during upstream outage"` |
| `request_id` | `text` | Сквозной correlation ID запроса | `0193f1a2-7b3c-7000-8000-000000000001` |
| `result` | `text NOT NULL` | Исход операции | `success` \| `rejected` \| `conflict` \| `failed` |
| `approval_ref` | `text` | Ссылка на `approval_id` из `admin_approvals` | `apr_0193f1a2...` |
| `prev_hash` / `entry_hash` | `text` | **Опциональная/конфигурируемая** цепочка SHA-256 хэшей (`AUDIT_HASH_CHAIN_ENABLED`) | `sha256(prev_hash \|\| id \|\| created_at \|\| actor \|\| action \|\| subject \|\| ...)` |

### 1.2. Защита от подмены, Fail-Closed правило и границы Hash-цепочки
1. **Append-only защита на уровне приложения и PostgreSQL:**
   - В `AdminService` отсутствуют методы `UPDATE` или `DELETE` для `audit_log`.
   - **Обязательная защита на уровне БД:** таблица `audit_log` принадлежит миграционной/административной роли (`tableowner`), а роль БД приложения (`<app_role>`, под которой работают `apps/api` и `apps/worker`) **не является владельцем таблицы (`tableowner <> <app_role>`)** и не имеет обходных привилегий (`SUPERUSER`, `BYPASSRLS`). Для `<app_role>` явно отзываются права `UPDATE`, `DELETE`, `TRUNCATE` (`REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM <app_role>`), при этом сохраняются `SELECT` и `INSERT` (плюс `USAGE` на sequence `audit_log_id_seq`) для штатной записи новых событий. Дополнительно поверх таблицы устанавливается триггер `BEFORE UPDATE OR DELETE OR TRUNCATE` (`prevent_audit_log_mutation()`), блокирующий любую модификацию исторических строк.
2. **Правило Fail-Closed для критичных мутаций:**
   - Запись в `audit_log` выполняется **в той же ACID-транзакции**, что и доменная мутация.
   - **Если `audit_log` не может зафиксировать критическую мутацию** (ошибка записи в БД, сбой триггера/ограничения или ошибка `SecretRedactor`), **вся транзакция ОБЯЗАТЕЛЬНО завершается ошибкой и откатывается (`ROLLBACK`)**. Выполнение мутации без записи в аудит строго запрещено.
3. **Опциональная/конфигурируемая Hash-цепочка (`prev_hash` -> `entry_hash`, честные гарантии):**
   - **Что гарантирует (при включении):** при каждой вставке вычисляется `entry_hash = sha256(prev_hash || id || created_at || actor || action || subject || ...)`. Цепочка обеспечивает криптографическое обнаружение случайного или прикладного изменения/удаления отдельных строк (`tamper-evidence`) при проверке верификатором.
   - **Честное ограничение (модель угроз DB-superuser):** если злоумышленник получил права **суперпользователя БД (`postgres`)**, он технически способен отключить триггеры, пересчитать и перезаписать всю цепочку хэшей с первой строки. Внутрибазовая hash-цепочка **не защищает** от компрометации суперпользователя БД без внешнего якоря — поэтому для высокой гарантии целостности рекомендуется периодически выгружать контрольный хэш (chain head) во внешнее неизменяемое хранилище / журнал логов.
4. **Аудит значимых отклонённых попыток:**
   - Все значимые отказы безопасности — попытки вызова L2/L3/L0-операций без прав (`403`), нарушение `tenantScope` (`403`), попытка самоподтверждения агентом (`403`), невалидный/истёкший/чужой `approval_id` (`428`/`403`), конфликт идемпотентности (`409`) и повторяющиеся ошибки аутентификации (`401`) — логируются в `audit_log` с `result = 'rejected'` (с защитным rate-limit на аудит-флуд).

---

## 2. Контракт `dry_run` и структура Diff

Любой инструмент уровня **L2** (а также опционально L1-черновики) поддерживает параметр `dry_run: true`.

При `dry_run: true`:
1. `AdminService` выполняет полную валидацию прав, схемы, `expectedVersion` и бизнес-инвариантов.
2. Загружает текущее состояние `before` и вычисляет целевое `after` без коммита изменений в доменные таблицы.
3. Для L2-операции создаёт заявку `pending_human` в `admin_approvals` и возвращает унифицированный `DryRunResult` с `approvalId`:

```json
{
  "dryRun": true,
  "action": "sources.update",
  "subject": "source:42",
  "valid": true,
  "diff": [
    { "path": "enabled", "op": "replace", "before": false, "after": true },
    { "path": "intervalMinutes", "op": "replace", "before": 60, "after": 30 }
  ],
  "impactSummary": {
    "affectedCount": 1,
    "riskLevel": "l2_approval_required",
    "warnings": ["Источник начнёт автоматический сбор каждые 30 минут"]
  },
  "approval": {
    "required": true,
    "mode": "human_approval_required",
    "approvalId": "apr_0193f1a3_9c8e...",
    "status": "pending_human",
    "expiresAt": "2026-12-15T03:40:00Z",
    "humanApprovalRequired": true
  }
}
```

---

## 3. Двухшаговый поток `Dry-Run -> Human Approval -> Retry with approval_id`

### 3.1. Зачем нужна привязка к параметрам и запрет самоподтверждения
Обычное подтверждение `confirm: true` уязвимо к ошибке агента (агент сделал `dry_run` для одного источника, а реальный вызов сделал для другого или с другими параметрами), а самоподтверждение агентом не защищает от галлюцинаций и компрометации промпта.

### 3.2. Механизм работы `admin_approvals` (1 таблица, без `cfm_`-токена)
1. **Шаг 1 — `Dry-Run` (`dry_run: true`):** сервер вычисляет канонический SHA-256 хэш от нормализованных параметров и целевых объектов:
   $$\text{paramsHash} = \text{SHA256}(\text{canonicalJson}(\{\text{action}, \text{subject}, \text{targetIds}, \text{payload}\}))$$
   В таблице `admin_approvals` создаётся запись со статусом `'pending_human'`:
   - `id` (`approval_id`, напр. `apr_0193f1a3_9c8e...`),
   - `requester_actor` (конкретный субъект/токен агента),
   - `action`, `subject`, `target_ids`, `params_hash`,
   - `expires_at` (**TTL = 24 часа** на ожидание одобрения человеком).
   Сервер возвращает `approval_id` агенту.
2. **Шаг 2 — `Human Approval`:** отдельный человек (`actor_type = 'human'`, scope `approvals:decide`, `approver !== requester_actor`) просматривает diff в Admin UI (`/admin/approvals`) или Admin API и переводит заявку в `'approved'` (фиксируются `approved_by` и `approved_at`). **AI-агент технически не может одобрить свою или чужую заявку.** (В качестве альтернативы оператор в UI может выполнить действие напрямую.)
3. **Шаг 3 — `Retry with approval_id` (исполнение):**
   - Агент-инициатор повторяет вызов того же инструмента с тем же набором параметров и передаёт `approval_id`.
   - Сервер проверяет запись в `admin_approvals`: запись существует, `status === 'approved'`, `used_at IS NULL`, `approved_at` в пределах окна исполнения (**TTL = 15 минут** после одобрения), **`requester_actor === ctx.actor`**, `action === ctx.action`, и **`params_hash` строго совпадает** с текущими аргументами и целевыми объектами вызова.
   - При успешном применении запись атомарно помечается `used_at = now()`, а `approval_id` записывается в `audit_log.approval_ref`. Повторное использование того же `approval_id` невозможно.
