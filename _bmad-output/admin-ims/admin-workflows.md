# Обязательные сквозные сценарии (18 End-to-End Workflows)

- **Контур:** Admin & IMS Platform (Admin UI + `/api/admin/*` + `/api/admin/mcp` + общий `AdminService` + `pg-boss` Worker + PostgreSQL)
- **Политика автономности (строгая):**
  - **L1 (Autonomous):** `read` / `preview` / `validate` / `draft` (без необратимых или живых мутаций продакшн-конфига/данных).
  - **L2 (`dry_run -> human approval -> retry with approval_id`):** 1) Агент вызывает инструмент с `dry_run: true`, сервер создаёт запись в `admin_approvals` со статусом `pending_human` и расчётом `diff`, возвращая `approval_id`. 2) Человек-оператор (`actor_type = 'human'`, `approvals:decide`) просматривает diff в Admin UI (`/admin/approvals`) и одобряет/отклоняет заявку. 3) Агент повторяет вызов с `approval_id` — сервер проверяет `status === 'approved'`, TTL, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарно помечает `used_at`. **Повторное использование (`used_at != null`), подмена `params_hash`, подмена актора и самоподтверждение (`self-approval`) отклоняются.**
  - **L3 (Human-only via Admin UI):** Операция выполняется исключительно человеком через Admin Web UI; для `actor_type = 'agent'` через MCP она заблокирована (`403 Forbidden`).
  - **L0 (Forbidden for Agents):** Операция технически запрещена для агентов (инструмент отсутствует в схеме MCP и блокируется в `AdminService`), например управление токенами, чтение `.env`/секретов, произвольный SQL/DDL.
- **Обязательные инварианты всех мутаций:**
  - **Fail-closed `audit_log`:** Любая мутация (UI, REST API, MCP) выполняется в одной транзакции с записью в `audit_log` (`actor`, `action`, `subject`, `reason`, `before`, `after`, `request_id`). При невозможности записать `audit_log` вся транзакция откатывается (`ROLLBACK`).
  - **Немедленный отзыв токена:** Проверка `revoked_at` выполняется на каждом запросе без перезапуска сервера (`≤ 1` сек).

---

## Сводная таблица сценариев

| ID | Название сценария | Домен | Уровень автономности (строгая политика) |
|---|---|---|---|
| WF-01 | Диагностика сбойного источника и предпросмотр парсинга (`sources.preview`) | Источники | **L1** (`read` / `preview`) |
| WF-02 | Создание черновика источника (`enabled: false`), включение и принудительный сбор | Источники | **L1** (`sources.preview`, `sources.create` draft) → **L2** (`sources.update`, `sources.fetch_now`) |
| WF-03 | Массовая пауза или отключение группы источников (`sources.bulk_toggle`) | Источники | **L3** (Human-Only via Admin UI) |
| WF-04 | Переключение модели LLM (`models.switch`) и проверка на SelectBench | AI-пайплайны | **L1** (`models.overview`) → **L2** (`dry_run -> human approval -> retry with approval_id`) |
| WF-05 | Изменение дневного/месячного бюджета LLM-сервиса (`budgets.update`) | Бюджеты | **L3** (Human-Only via Admin UI) |
| WF-06 | Восстановление зависшего `receipt` и перезапуск упавших статей | Задачи и очереди | **L1** (`ops.runs_list`) → **L2** (`billed === false` / `<= 10` статей) / **L3** (`billed === true\|null` или `> 10` статей) |
| WF-07 | Поиск материала, инспекция цепочки (`content.get_chain`) и переобработка (`content.rerun`) | Контент | **L1** (`read`) → **L2** (1 статья) / **L3** (массовый >1) |
| WF-08 | Редакционная модерация (`content.moderate`, `events.correct`) | Контент и события | **L2** (одиночные правки) / **L3** (массовое скрытие > 10 за 5 мин, human-only UI) |
| WF-09 | Обработка пользовательской жалобы (`feedback`), удаление PII (`feedback.erase`) и бан | Модерация | **L1** (`feedback.list`) → **L2** (`feedback.update`) / **L3** (`feedback.erase` PII, human-only UI) |
| WF-10 | Разрешение застрявшей доставки уведомлений (`unknown` delivery) без дублей | Уведомления | **L1** (`ops.runs_list`) → **L3** (`ops.resolve_delivery`, human-only UI, идемпотентно) |
| WF-11 | Настройка и переключение канала уведомлений (`notify.toggle_target` Feishu/DingTalk) | Уведомления | **L1** (`settings.overview` с маскированием) → **L3** (`notify.toggle_target`, human-only UI) |
| WF-12 | Валидация и развёртывание отраслевой таксономии (Phase 2C) | Конфигурация | **L1** (`config.validate`) → **L2** (`config.apply`) / **L3** (удаление активных узлов или пороги > ±15 п.п.) |
| WF-13 | Изоляция контуров: отказ анонимного/публичного доступа к Admin MCP | Безопасность | Негативный / Блокировка (`401` / изоляция `/api/mcp`) |
| WF-14 | Попытка эскалации привилегий (L1-агент пытается L3/L0 или self-confirm L2) | IAM и RBAC | Негативный / Блокировка (`403 Forbidden`) |
| WF-15 | Нарушение контракта L2 `approval_id` (TTL, replay `used_at`, подмена `params_hash` / актора) | Guardrails | Негативный / Блокировка (`409 Conflict` / `422` / `403`) |
| WF-16 | Управление IMS-сущностями: черновик организации и публикация (Phase 2D) | Модули IMS | **L1** (`ims.upsert_draft` `pending_review`) → **L3** (`ims.publish` → `approved`, human-only UI) |
| WF-17 | Просмотр `audit_log` (`audit.list`), расследование по `request_id` и проверка fail-closed | Аудит | **L1** (`read`) + инвариант `ROLLBACK` при сбое `audit_log` |
| WF-18 | Аварийный отзыв скомпрометированного MCP-токена оператором | IAM и восстановление | **L3** (human-only UI `/admin/iam/tokens`) / **L0** (запрещено агентам); эффект ≤ 1 сек |

---

## Детальное описание сценариев

### WF-01: Диагностика сбойного источника и предпросмотр парсинга (`preview`)
- **Уровень автономности:** **L1 (Autonomous — `read` / `preview`)**.
- **Акторы:** AI-агент (через MCP) или Оператор (UI `/admin/sources`).
- **Права доступа:** `sources:read`.
- **Предусловия:** В БД есть источник со статусом `health = 'failing'` (`fail_count >= 5`).
- **Пошаговая последовательность:**
  1. Агент вызывает `sources.list(health: "failing")` → `AdminService.listSources`.
  2. Выбирает проблемный источник `id` и вызывает `sources.get(sourceId)` для чтения `last_error` и истории `fetch_runs`.
  3. Вызывает `sources.preview(sourceId)` → `AdminService.previewSource` (без записи в БД).
- **Ожидаемый результат:** Возвращён список распарсенных кандидатов материалов или точная ошибка сети/парсера без изменения состояния БД.
- **Ошибки:** `404` если источник не найден; `422` если URL нарушает SSRF-ограничения.
- **Критерии приёмки:** Вызов полностью идемпотентен, не создаёт записей в `articles` и `fetch_runs`, время ответа ≤ 15с.

### WF-02: Создание черновика источника (`enabled: false`), включение и принудительный сбор
- **Уровень автономности:** **L1 (`sources.preview`, `sources.create` draft `enabled: false`) → L2 (`sources.update`, `sources.fetch_now`: `dry_run -> human approval -> retry with approval_id`)**.
- **Акторы:** AI-агент (`sources:write`, `sources:run`) + Человек-подтверждающий (`/admin/approvals`).
- **Права доступа:** `sources:write`, `sources:run`.
- **Предусловия:** Источник прошёл L1 `sources.preview` с валидным RSS/JSON/web_list URL.
- **Пошаговая последовательность:**
  1. **L1 (Draft):** Агент вызывает `sources.create({ draft: { ..., enabled: false }, reason })`. `AdminService` валидирует Zod + SSRF и создаёт отключённый черновик (`enabled = false`) с записью в `audit_log` (для агента `enabled: true` принудительно запрещён).
  2. **Dry-Run (L2):** Агент вызывает `sources.update({ sourceId, patch: { enabled: true }, dry_run: true, reason })` (и/или `sources.fetch_now({ sourceId, dry_run: true, reason })`). `AdminService` рассчитывает `diff`, создаёт заявку `pending_human` в `admin_approvals` и возвращает `approval_id` + `diff`.
  3. **Human Approval:** Человек в `/admin/approvals` проверяет параметры по `approval_id` и нажимает **Approve** — заявка `admin_approvals` переводится в `approved`. Попытка агента самоподтвердить заявку отклоняется (`403`).
  4. **Retry with `approval_id` (L2):** Агент повторяет вызов `sources.update` / `sources.fetch_now` с `dry_run: false` и `approval_id`. `AdminService` проверяет `status === 'approved'`, TTL, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash`, атомарно помечает `used_at`, применяет изменение (или ставит job в `pg-boss`) и пишет в `audit_log` (fail-closed).
- **Ожидаемый результат:** Черновик источника создан в L1, включение/сбор выполнены после одобрения человеком в `/admin/approvals`, в `audit_log` зафиксированы действия с `request_id`.
- **Ошибки:** `409` при дубликате URL/ключа или уже использованном `approval_id` (`used_at != null`); `422` при SSRF/схеме/несовпадении `params_hash`; `403` при попытке self-approval или чужом `requester_actor`.
- **Критерии приёмки:** Агент не может создать сразу активный источник (`enabled: true`) без одобрения человеком через `/admin/approvals`.

### WF-03: Массовая пауза или отключение группы источников
- **Уровень автономности:** **L3 (Human-Only via Admin UI)**.
- **Акторы:** Оператор-человек (`/admin/sources`, права `sources:write` + `sources:bulk`).
- **Пошаговая последовательность:**
  1. Оператор в Admin UI `/admin/sources` выбирает группу источников и инициирует `sources.bulk_toggle({ sourceIds, enabled: false, reason })`.
  2. `AdminService` проверяет запрет отключения последнего активного `editorial`-источника, в атомарной транзакции обновляет `sources.enabled = false` и пишет `audit_log` (fail-closed: сбой аудита откатывает весь батч).
  3. Любая попытка AI-агента вызвать `sources.bulk_toggle` через MCP отклоняется (`403 Forbidden`, L3 Human-Only).
- **Ожидаемый результат:** Отключены только выбранные оператором источники; `sources:bulk` недоступен агентам.
- **Ошибки:** `403` при вызове через MCP (`actor_type = 'agent'`); `409` при попытке отключить все `editorial`-источники без подтверждения.

### WF-04: Переключение модели LLM для этапа пайплайна и проверка на SelectBench
- **Уровень автономности:** **L1 (`read`) → L2 (`dry_run -> human approval -> retry with approval_id`)**.
- **Акторы:** AI-агент (`models:read`, `models:write`) + Человек (`/admin/approvals`), либо оператор в `/admin/models`.
- **Пошаговая последовательность:**
  1. **L1:** Агент читает маршрутизацию и бенчмарки через `models.overview({ days: 7 })`.
  2. **Dry-Run (L2):** Агент вызывает `models.switch({ capability: "summarize", model, dry_run: true, reason })`. `AdminService` проверяет `MODELS[model]` (включая требование `vision`), создаёт заявку `pending_human` в `admin_approvals` и возвращает `approval_id` + `diff`.
  3. **Human Approval & Retry (L2):** После одобрения человеком в `/admin/approvals` агент повторяет `models.switch` с `dry_run: false` и `approval_id`. `AdminService` проверяет контракт `admin_approvals`, атомарно помечает `used_at`, обновляет маршрут и пишет `audit_log` (fail-closed).
- **Ожидаемый результат:** Конфигурация этапа обновлена, в `audit_log` зафиксирован diff (`before` → `after`).
- **Ошибки:** `422` при неизвестной `capability` или несовместимой модели.

### WF-05: Изменение дневного/месячного бюджета LLM-сервиса
- **Уровень автономности:** **L3 (Human-Only via Admin UI)**.
- **Акторы:** Оператор-человек (`/admin/models` / `/admin/settings`, право `budgets:write`).
- **Пошаговая последовательность:**
  1. **L1 (диагностика агентом):** Агент запрашивает текущие лимиты через `models.overview` или `settings.overview` и при необходимости формирует рекомендацию для оператора.
  2. **L3 (Human-Only):** Человек в Admin UI выполняет `budgets.update({ service, perMinute, perHour, perDay, reason })` (`PUT /api/admin/budgets/:service`). Любая попытка AI-агента вызвать `budgets.update` через MCP отклоняется (`403 Forbidden`).
- **Ожидаемый результат:** Лимит обновлён в `budgets`, запись в `audit_log` содержит `reason` и точные суммы `before`/`after`.

### WF-06: Восстановление зависшего `receipt` и перезапуск упавших статей
- **Уровень автономности:** **L1 (`ops.runs_list`) → L2 (`ops.release_receipt` с `billed === false` и `ops.requeue_failed` `<= 10` статей) / L3 (`billed === true | null` или `> 10` статей, human-only UI)**.
- **Акторы:** AI-агент (`ops:read`, `ops:recover`) + Человек (`/admin/approvals` / `/admin/runs`).
- **Пошаговая последовательность:**
  1. **L1:** Агент вызывает `ops.runs_list()` и выявляет зависший `receipt_id` или упавшие статьи.
  2. **Dry-Run (L2):** Агент вызывает `ops.release_receipt({ receiptId, billed: false, note, dry_run: true })` (допустимо для L2 только при подтверждённом `billed === false`) и/или `ops.requeue_failed({ group, dry_run: true, reason })` (потолок `<= 10` статей для агента). Система создаёт запись в `admin_approvals` и возвращает `approval_id` + `diff`.
  3. **Human Approval & Retry (L2):** После одобрения человеком в `/admin/approvals` агент повторяет вызов с `approval_id` (сервер проверяет `admin_approvals` и атомарно помечает `used_at`).
- **Ожидаемый результат:** Блокировка снята, статьи поставлены в `pg-boss`, в `audit_log` отражены оба действия (fail-closed).
- **Ошибки:** `403` если `billed === true | null` или в выборке `> 10` статей (L3 human-only); `409` при повторном `release` (идемпотентность).

### WF-07: Поиск материала, инспекция цепочки (`content.get_chain`) и переобработка (`content.rerun`)
- **Уровень автономности:** **L1 (`read`) → L2 (`dry_run -> human approval -> retry with approval_id` для 1 статьи) / L3 (массовый >1, human-only UI)**.
- **Акторы:** AI-агент (`content:read`, `content:rerun`) + Человек (`/admin/approvals` / `/admin/content/:id`).
- **Пошаговая последовательность:**
  1. **L1:** Агент ищет материал через `content.search({ q })` и запрашивает цепочку `content.get_chain({ articleId })`.
  2. **Dry-Run (L2):** Вызывает `content.rerun({ articleId, step, dry_run: true, reason })` → получает `approval_id` + `diff`.
  3. **Human Approval & Retry (L2):** После одобрения в `/admin/approvals` повторяет `content.rerun` с `approval_id`.
- **Ожидаемый результат:** Задача переобработки поставлена в очередь, в `audit_log` зафиксирован запуск `rerun`.

### WF-08: Редакционная модерация: `content.moderate` и `events.correct`
- **Уровень автономности:** **L2** (одиночные `content.moderate` — `visibility`, `seo`, `override` и `events.correct` — открепление/слияние историй) / **L3 (Human-only via Admin UI)** (массовое снятие публикаций > 10 за 5 мин).
- **Акторы:** AI-агент (`content:moderate`) + Редактор (`/admin/approvals`, `/admin/content/:id`).
- **Пошаговая последовательность:**
  1. **Dry-Run (L2):** Агент формирует diff через `content.moderate` / `events.correct` с `dry_run: true` и получает `approval_id`.
  2. **Human Approval & Retry (L2):** Редактор одобряет diff в `/admin/approvals`, агент повторяет вызов с `approval_id`.
  3. Кеш публичного API/MCP (`/api/v1/*`, `/api/mcp`) немедленно инвалидируется, `audit_log` записывается атомарно.
- **Критерии приёмки:** Скрытый (`withdrawn`) материал исчезает из публичного `/api/mcp` и `/api/v1/items` за `≤ 1` сек.

### WF-09: Обработка пользовательской жалобы (`feedback`), удаление PII (`feedback.erase`) и бан
- **Уровень автономности:** **L1 (`read`) → L2 (обновление статуса / бан) / L3 (`feedback.erase` PII — human-only via Admin UI)**.
- **Акторы:** Модератор (`/admin/feedback`, `/admin/approvals`) и AI-агент (`feedback:read`, `feedback:write`).
- **Пошаговая последовательность:**
  1. **L1:** Просмотр списка через `feedback.list({ status })`.
  2. **L2:** Для обновления статуса или добавления хэша в `feedback_bans` агент вызывает `feedback.update(..., dry_run: true)` → получает `approval_id` → одобрение человеком в `/admin/approvals` → повтор с `approval_id`.
  3. **L3 (Human-only):** Необратимое удаление PII (`feedback.erase`, `POST /api/admin/feedback/:id/erase`, право `feedback:erase`) выполняется **только человеком в Admin UI `/admin/feedback`**. Попытка агента вызвать `feedback.erase` через MCP отклоняется (`403 Forbidden`).
- **Критерии приёмки:** В `audit_log` при `erase` не утекают затёртые персональные данные (email/скриншот).

### WF-10: Разрешение застрявшей доставки уведомлений (`unknown` delivery) без дублей
- **Уровень автономности:** **L1 (`read`/диагностика)** → **L3 (`ops.resolve_delivery` — human-only via Admin UI)**.
- **Акторы:** AI-агент (`ops:read`, диагностика) + Оператор (`/admin/runs`, `ops:recover`, human-only).
- **Предусловия:** В таблице `deliveries` есть запись в состоянии `unknown` (таймаут внешнего вебхука; авто-ретрай запрещён).
- **Пошаговая последовательность:**
  1. **L1:** Агент проверяет статус через `ops.runs_list()` и формирует диагностический отчёт.
  2. **L3 (Human-only):** Оператор после внешней проверки вызывает `POST /api/admin/deliveries/:id/resolve` (`ops.resolve_delivery`: `sent` | `failed_retry` | `skipped`) в `/admin/runs`. Агент не может самостоятельно разрешить `unknown` доставку (`403 Forbidden`).
- **Ошибки:** `409 Conflict` при повторной попытке разрешить уже закрытую доставку (идемпотентность).

### WF-11: Настройка и переключение канала уведомлений (`notify.toggle_target` Feishu/DingTalk)
- **Уровень автономности:** **L1 (`read` с маскированием)** → **L3 (`notify.toggle_target` — human-only via Admin UI)**.
- **Акторы:** AI-агент (`settings:read`) + Оператор (`/admin/settings`, `notify:write`, human-only).
- **Пошаговая последовательность:**
  1. **L1:** Агент читает список каналов через `settings.overview()` — секретные вебхук-токены маскируются `SecretRedactor` (`***`).
  2. **L3 (Human-only):** Изменение параметров/включение/выключение канала (`notify.toggle_target`) выполняется только человеком в `/admin/settings` с SSRF-валидацией.
- **Критерии приёмки:** Секреты вебхуков никогда не возвращаются в MCP/API и не пишутся в открытом виде в `audit_log`.

### WF-12: Валидация и развёртывание отраслевой таксономии (Phase 2C)
- **Уровень автономности:** **L1 (`config.validate`) → L2 (`config.apply`: добавление/обновление тем/тегов/синонимов) / L3 (удаление активных категорий/тем или изменение порогов `selection.thresholds` > ±15 п.п., human-only UI)**.
- **Акторы:** AI-агент (`config:read`, `config:write` / `taxonomy:write`) + Человек (`/admin/approvals` / `/admin/settings`).
- **Пошаговая последовательность:**
  1. **L1 (`validate`):** Агент вызывает `config.validate({ namespace, scope, data })` → проверка ссылочной целостности и слагов.
  2. **Dry-Run (L2):** Агент вызывает `config.apply({ namespace, scope, data, expectedVersion, dry_run: true, reason })` → получает `approval_id`. Если обнаружено удаление активных узлов или сдвиг порогов > ±15 п.п., операция переводится в **L3 (human-only UI)**.
  3. **Human Approval & Retry (L2):** После одобрения человеком в `/admin/approvals` агент повторяет `config.apply` с `approval_id`.
- **Ожидаемый результат:** Версия таксономии применена атомарно с оптимистичной блокировкой `expectedVersion`, записана в `audit_log`.

### WF-13: Изоляция контуров: отказ анонимного/публичного доступа к Admin MCP
- **Уровень автономности:** Негативный / P0 Security Gate.
- **Пошаговая последовательность:**
  1. Клиент запрашивает `tools/list` на публичном `POST /api/mcp`.
  2. Клиент отправляет запрос на `POST /api/admin/mcp` без `Authorization` или с неверным Bearer-токеном.
- **Ожидаемый результат:** `/api/mcp` возвращает **только** публичные read-only инструменты; `/api/admin/mcp` возвращает `401 Unauthorized` без утечки стеков ошибок.

### WF-14: Попытка эскалации привилегий (L1-агент пытается L3/L0 или self-confirm L2)
- **Уровень автономности:** Негативный / Security Gate (`403 Forbidden`).
- **Пошаговая последовательность:**
  1. Агент с `sources:read`-токеном пытается вызвать `sources.update` (`dry_run: true`).
  2. Агент со scope `sources:write` пытается вызвать L3-операцию (`feedback.erase`, `ops.resolve_delivery`, `notify.toggle_target`, `ims.publish`, `sources.bulk_toggle`, `budgets.update`) или L0-операцию (`iam.manage_token`), либо пытается самостоятельно одобрить/подтвердить свою L2-заявку (`self-confirm`).
- **Ожидаемый результат:** Все попытки отклоняются с `403 Forbidden`, ни одна таблица БД не изменяется, попытка эскалации фиксируется в `audit_log` (`result = 'rejected'`).

### WF-15: Нарушение контракта L2 `approval_id` (TTL, replay `used_at`, подмена `params_hash` / актора)
- **Уровень автономности:** Негативный / Guardrails (`409 Conflict` / `422` / `403`).
- **Пошаговая последовательность:**
  1. Агент повторяет вызов с просроченным `approval_id` (TTL ожидания или окна исполнения истёк).
  2. Агент повторно использует уже применённый `approval_id` (`used_at != null` в `admin_approvals`, replay attack).
  3. Агент передаёт одобренный `approval_id`, но изменяет параметры операции (`params_hash` не совпадает), целевые объекты (`target_objects`), имя операции (`action`) или вызывает `approval_id` от имени другого актора (`requester_actor !== ctx.actor`), либо пытается самоподтвердить заявку (`self-approval`).
- **Ожидаемый результат:** `AdminService` отклоняет запрос с `409 Conflict` / `422` / `403`, БД не изменяется.

### WF-16: Управление IMS-сущностями: черновик организации и публикация (Phase 2D)
- **Уровень автономности:** **L1 (`draft` `pending_review`) → L3 (`ims.publish` → `approved` — human-only via Admin UI `/admin/ims/orgs`)**.
- **Акторы:** AI-агент (`ims:draft`) + `industry_admin` (человек в UI, `ims:write`).
- **Пошаговая последовательность:**
  1. **L1 (`draft`):** Агент создаёт/обновляет черновик организации (`ims.upsert_draft` со статусом `pending_review`) в пределах своего `tenant_id`.
  2. **L3 (Human-only):** Оператор-человек в `/admin/ims/orgs` проверяет профиль и вызывает `ims.publish`, переводя статус в `approved`.
- **Ожидаемый результат:** Изоляция `tenant_id` соблюдена на уровне API, MCP и SQL; кросс-тенантный доступ возвращает `403`.

### WF-17: Просмотр `audit_log`, расследование по `request_id` и проверка fail-closed
- **Уровень автономности:** **L1 (`read`)** + обязательный системный инвариант **fail-closed**.
- **Пошаговая последовательность:**
  1. Оператор (`/admin/audit`) или агент (`audit.list` со scope `audit:read`) фильтрует лог по `actor`, `actor_type`, `action`, `result`, `subject`, `request_id` и проверяет `before`/`after` diff.
  2. **Инвариант fail-closed:** При симулированной недоступности/ошибке записи в таблицу `audit_log` любая критичная мутация (включая L2 `confirm` и L3 UI-действия) немедленно откатывается (`ROLLBACK`).

### WF-18: Аварийный отзыв скомпрометированного MCP-токена оператором
- **Уровень автономности:** **L3 (human-only via Admin UI `/admin/iam/tokens`) / L0 (Forbidden for Agents)**.
- **Акторы:** `super_admin` (только Web UI `/admin/iam/tokens` или серверный CLI).
- **Пошаговая последовательность:**
  1. Оператор открывает `/admin/iam/tokens`, находит токен по префиксу/ID и нажимает «Отозвать» (с подтверждением).
  2. `AdminService` устанавливает `revoked_at = NOW()`, инвалидирует кеш авторизации (без перезапуска сервера) и фиксирует отзыв в `audit_log` (fail-closed).
- **Ожидаемый результат:** Любой последующий запрос с этим токеном на `/api/admin/mcp` или `/api/admin/*` **немедленно** (`≤ 1` сек, без перезапуска сервера) получает `401 Unauthorized`. Попытка агента управлять токенами через MCP заблокирована (L0).
