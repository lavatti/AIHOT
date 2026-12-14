# Мониторинг, очереди, интеграции и восстановление (`ops.recover`)

- **Роль:** Winston (System Architect)
- **Референсы в коде:** `packages/backend/src/admin/runs.ts`, `packages/backend/src/operations/recover.ts`, `packages/backend/src/operations/alerts.ts`, `packages/backend/src/admin/settings.ts`, `packages/backend/src/notify/deliver.ts`

---

## 1. System Overview (Раздел 4.1)

Единый агрегированный эндпоинт `GET /api/admin/overview` и MCP-инструмент `ops.overview` предоставляют AI-агенту и оператору полную картину здоровья системы за один вызов (без необходимости делать 6 разных запросов):

1. **Процессы (`processes`):** Heartbeats `api`, `worker`, `media` (`listHeartbeats()`, `alive` при возрасте < 3 мин).
2. **Очереди и задачи (`queuesSummary`):** Количество активных/ожидающих/упавших задач в `pgboss.job`, статус последних прогонов `job_runs` (`22` cron-задачи ядра + задачи модулей).
3. **Источники (`sourcesSummary`):** Всего, включено, в статусе `failing` (`fail_count >= 5`), отстающих по расписанию.
4. **LLM и бюджеты (`llmSummary`):** Статус circuit breakers (`modelCircuits()`), количество `unknown` / `failed` receipts за 24ч, процент исчерпания дневных бюджетов `budgets`.
5. **Активные алерты (`alerts`):** Вывод `collectFindings()` с приоритетами `now` / `today` / `later` (без секретов).

---

## 2. Управление очередями, расписаниями и задачами (Раздел 4.8)

1. **Наблюдаемость (`ops.runs_list`):**
   - Возвращает `runsOverview()` из `admin/runs.ts`: `jobs`, `timeline`, `queues`, `failedJobs`, `grouping`, `lagging`, `receipts.issues`, `deliveries`, `errors`, `retrying`, `ingest`.
2. **Безопасное управление задачами через Admin API / MCP:**
   - **Разрешено (L2 — через `dry_run: true` -> `approval_id` -> одобрение человека):**
     - `sources.fetch_now` — постановка внеочередного сбора источника (с кулдауном 60 сек).
     - `content.rerun` — перезапуск конкретного этапа пайплайна для одной статьи (L2 для 1 статьи; массовый `> 1` — L3 Human-Only).
     - `ops.requeue_failed` — возврат упавших статей (`processing_state = 'failed'`) в обработку (**L2 при `<= 10` шт., L3 Human-Only при `> 10` шт.**).
   - **Запрещено для AI-агентов (L0):**
     - Прямая очистка/удаление таблиц `pgboss.*`, произвольное изменение cron-выражений ядра в runtime без конфига, обход лимитов `budgets` при массовом `requeue`.

---

## 3. Уведомления, интеграции и гигиена секретов (Раздел 4.9)

1. **Управление каналами (`notify_targets`):**
   - В БД хранятся `key`, `purpose`, `kind` (`feishu` / `dingtalk`), `enabled`, `enabled_at`, `config_ref`, `note`.
   - При включении канала (`setTargetEnabled` в `admin/settings.ts`) обновляется `enabled_at = now()`, чтобы старые материалы не улетели в чат задним числом.
   - Переключение статуса (`notify.toggle_target`) относится к **Dangerous (L3)**, так как влияет на внешние коммуникации.
2. **Гигиена секретов интеграций:**
   - Вебхук-URL с токенами, ключи `SocialData` / `Dajiala` / `Jina` / LLM-провайдеров хранятся **только** в `.env` / Secret Manager, а в БД присутствует лишь символическая ссылка `config_ref` (например, `"FEISHU_MAIN_WEBHOOK"`).
   - Через `settings.overview` и `sources.get` возвращается только `config_ref` и булев флаг `configured: boolean` (`pushEnabled`), но **никогда** сам URL или ключ.
   - Создание новых webhook-интеграций через MCP возможно только с привязкой к уже преднастроенному `config_ref` (или с явным human approval при добавлении нового домена в allowlist).

---

## 4. Восстановление и разбор зависших состояний (`ops.recover`, Раздел 4.10)

В `packages/backend/src/operations/recover.ts` уже реализован надёжный механизм `recoverStaleWork()` (каждые 10 минут), который:
- Закрывает прерванные прогоны (`closeInterruptedRuns()`),
- Помечает зависшие `pending` receipts как `unknown` (`markStalePendingReceipts()`),
- **Один раз** автоматически отпускает `unknown` receipt старше 30 минут (`autoReleaseUnknownReceipts()`),
- Перезапускает задачи после отпущенных receipts (`retryReleasedReceiptJobs()`),
- Помечает зависшие `sending` доставки как `unknown` (`markStaleDeliveries()`).

### Правила ручного/агентного восстановления поверх `ops.recover`
1. **Зависшие LLM Receipts (`ops.release_receipt`):**
   - Если receipt повторно попал в `unknown` (или требует немедленного разбора до 30 минут), он ожидает ручной сверки биллинга.
   - Если `billed === false` подтверждён — агент может выполнить выпуск на уровне **L2 (Dry-Run + Confirm)**.
   - Если `billed === true` или `billed === null` — требуется **L3 (Human Approval)**, чтобы исключить двойную оплату без ведома оператора.
2. **Зависшие доставки (`ops.resolve_delivery`):**
   - В `notify/deliver.ts` доставки в статусе `unknown` намеренно **не** переотправляются автоматически, чтобы не дублировать сообщения во внешних чатах.
   - Агент может диагностировать проблему через `ops.runs_list`, но вызов `ops.resolve_delivery` (`sent` / `failed`) всегда требует **L3 (Human-Only)**.
