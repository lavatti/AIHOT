# Функциональные требования: Admin & IMS Platform и авторизованный Admin/IMS MCP

- **Инициатива:** BMAD Stage 1 — LabourLens Administrative Management Platform
- **Роли:** John (Product Manager) & Sofia (Product Owner)
- **Статус:** **Pending Owner Approval (Reviewed by BMAD)** (ревизия Stage 1 по пакету `OD-01..OD-08`; без изменений кода)
- **Базовый контекст:** `lavatti/AIHOT` (`test-server` @ `f9dbade`), [owner-decisions.md](./owner-decisions.md), [scope-and-boundaries.md](./scope-and-boundaries.md), [implementation-roadmap.md](./implementation-roadmap.md)

---

## Легенда статусов покрытия и фаз Stage 2
- **Существует (`apps/api/src/routes/admin.ts`)** — реализовано в текущем бэкенде для cookie-админки (`adminHandler`).
- **Существует частично** — базовая логика/таблицы есть, но отсутствуют разделение `Human`/`AI-Agent`, fine-grained скоупы, политика `L1/L2/L3/L0`, fail-closed аудит или MCP-обёртка.
- **Новое (Фаза 2A MVP)** — реализуется в первом релизе Stage 2 (Admin MSP MVP: API + MCP + обязательный Admin UI минимум).
- **Новое (Фаза 2B / 2C / 2D)** — последующие функциональные фазы Stage 2 (2B: Multi-User RBAC/Tenancy; 2C: DB-таксономия; 2D: Управление модулями и `modules/ims-*`).

---

## 4.1 Системный контур, конфигурация и диагностика (`FR-SYS-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-SYS-01** | Просмотр профиля текущей административной сессии/актора, `actor_type` (`human` \| `agent`), CSRF-токена и режима dev. | **Существует:** `GET /api/admin/me`. **Новое:** возврат `actor_type`, `roles`, `tenant_id`, fine-grained `scopes`. | P0 / Фаза 2A |
| **FR-SYS-02** | Просмотр и управление общими настройками инстанса, контактных данных и счётчиков навигации админки. | **Существует:** `GET /api/admin/settings`, `POST /api/admin/settings/contact-qr`, `GET /api/admin/nav-counts`. | P0 / Фаза 2A |
| **FR-SYS-03** | Проверка состояния здоровья API, БД и очереди задач. | **Существует:** `GET /api/health`. **Новое:** диагностика готовности MCP-контура (2A) и IMS-модулей (2D) без утечки секретов и `.env`. | P0 / Фаза 2A |
| **FR-SYS-04** | Чтение активной конфигурации отрасли/сайта (`SITE`, флаги `COLLECT_ENABLED`, `MODEL_CALLS_ENABLED`, `MULTI_TENANT`) в **read-only** виде без секретных значений (с `SecretRedactor`). | **Новое:** endpoint и L1-инструмент интроспекции безопасного подмножества runtime-конфигурации. | P0 / Фаза 2A |

---

## 4.2 Идентификация, аутентификация и IAM (`FR-IAM-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-IAM-01** | Сохранение 100% обратной совместимости с однопользовательским режимом (`ADMIN_PASSWORD`, `admin@local`, `admin_sessions` с HMAC + `SESSION_SECRET`, CSRF `x-csrf-token`, rate-limit 10 попыток / IP / 15 мин). | **Существует:** `apps/api/src/routes/admin-auth.ts`, `packages/backend/src/admin/auth.ts`. Маппится в `Principal` (`super_admin`, `actor_type = 'human'`). | P0 / Фаза 2A |
| **FR-IAM-02** | Таблица `service_tokens` в БД и аддитивный слой `Principal` со строгим разделением **`Human` (`actor_type = 'human'`) vs `AI-Agent` (`actor_type = 'agent'`)**: SHA-256 хеши (`timingSafeEqual`), **fine-grained скоупы**, TTL (`expires_at`), мгновенный отзыв (`revoked_at`) без рестарта, однократный показ секрета при создании, безопасный bootstrap. | **Новое** (`OD-02`, `OD-03`). | P0 / Фаза 2A |
| **FR-IAM-03** | Управление сервисными ключами (выпуск, просмотр списка без секретов, отзыв) и одобрение заявок L2 (`approvals:decide`) строго для **`actor_type = 'human'`** в Admin UI/CLI (**L0 — запрещено для агентов**). | **Новое** (`OD-02`, `OD-04`). | P0 / Фаза 2A |
| **FR-IAM-04** | Многопользовательская модель и ролевой доступ (RBAC): таблицы `tenants`, `users`, `tenant_memberships` с ролями `super_admin`, `industry_admin`, `org_admin`, `analyst`, `educator`, `client`. | **Новое** (ранее столбец `role` удалён в `0051_drop_unused_state.sql`). | P0 / Фаза 2B |
| **FR-IAM-05** | Строгая изоляция тенантов и организаций: `tenant_id` и `organization_id` извлекаются исключительно из аутентифицированного `Principal`, а не из тела запроса. | **Новое.** | P0 / Фаза 2B |

---

## 4.3 Управление источниками и сбором данных (`FR-SRC-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-SRC-01** | Просмотр списка источников, их здоровья (`health`, `fail_count`, `last_error`), расписания и карточки источника (**L1**). | **Существует:** `GET /api/admin/sources`, `GET /api/admin/sources/:id`. | P0 / Фаза 2A |
| **FR-SRC-02** | Предпросмотр (`dry-run` парсинга) нового или сохранённого источника до включения в сбор через SSRF-проверку (**L1**). | **Существует:** `POST /api/admin/sources/preview`, `POST /api/admin/sources/:id/preview`. | P0 / Фаза 2A |
| **FR-SRC-03** | Создание черновика источника `sources.create` (`enabled: false` draft) — **L1**; изменение и принудительный сбор одиночного источника (`sources.update`, `sources.fetch_now` с кулдауном 60 сек/источник, SSRF, `reason`, запрет отключения последнего активного `editorial`-источника) — строго **L2 (`dry_run` + `approval_id`)**. | **Существует частично:** `POST /api/admin/sources`, `PATCH /api/admin/sources/:id`, `POST /api/admin/sources/:id/fetch`. **Новое:** строгие инварианты политики L1/L2. | P0 / Фаза 2A |
| **FR-SRC-04** | Пакетное управление источниками (`sources.bulk_toggle`) с жёстким лимитом размера батча: строго **L3 (Human-Only)**. | **Новое** (`OD-04`). | P1 / Фаза 2A |
| **FR-SRC-05** | Коннекторы структурированных отраслевых данных (BLS, Eurostat SDMX, ILOSTAT, OECD). | **Новое** (`modules/ims-intelligence`). | P2 / Фаза 2D |

---

## 4.4 Управление AI-пайплайном, моделями, бюджетами и SelectBench (`FR-AI-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-AI-01** | Просмотр обзора моделей, статистики расходов (`receipts`, `receipt_attempts`) и текущих лимитов бюджетов за период (`days` 1..90) (**L1**). | **Существует:** `GET /api/admin/models`. | P0 / Фаза 2A |
| **FR-AI-02** | Переключение активной модели / маршрутизации по этапам пайплайна (`prefilter`..`report`) с проверкой `capabilityAcceptsModel` — через **L2 (`dry_run` + `approval_id`)**. | **Существует:** `POST /api/admin/models/:capability`. **Новое:** цикл `dry_run -> human approval -> retry с approval_id` для агента. | P0 / Фаза 2A |
| **FR-AI-03** | Обновление лимитов бюджетов по сервисам (`PUT /api/admin/budgets/:service` / `budgets.update`): строго **L3 (Human-Only)**. | **Существует:** `PUT /api/admin/budgets/:service`. **Новое:** строгая защита L3 (Human-Only). | P0 / Фаза 2A |
| **FR-AI-04** | Освобождение зависших квитанций (`releaseReceipt`: **L2** при `billed === false`, **L3** при `billed === true`/`null`) и просмотр/импорт `SelectBench`. | **Существует:** `POST /api/admin/receipts/:id/release`, `GET/POST /api/admin/selectbench*`. | P0 / Фаза 2A |
| **FR-AI-05** | Поддержка бенчмарков и квот для IMS-извлечения навыков и спроса (`ims.extract-demand`) с привязкой к `receipts` и `budgets`. | **Новое.** | P2 / Фаза 2D |

---

## 4.5 Редакционное управление контентом, событиями и обратной связью (`FR-CNT-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-CNT-01** | Поиск материалов и просмотр полной цепочки обработки материала (исходник → анализ → публикация → событие) (**L1**). | **Существует:** `GET /api/admin/content`, `GET /api/admin/content/:id`. | P0 / Фаза 2A |
| **FR-CNT-02** | Одиночная модерация (`visibility`, `seo`, `override`, `detach`, `stories/merge`) и точечный `content.rerun` (1 материал) — **L2 (`dry_run` + `approval_id`)**; массовое снятие публикаций — строго **L3 (Human-Only)**. | **Существует:** `POST /api/admin/content/:id/{visibility,seo,override,rerun,detach}`, `POST /api/admin/stories/merge`. | P0 / Фаза 2A |
| **FR-CNT-03** | Управление обратной связью и банами: просмотр/обновление статуса и баны; необратимое стирание (`feedback/:id/erase`, удаление PII) — строго **L3 (Human-Only)**. | **Существует:** `GET/PATCH /api/admin/feedback*`, `POST /api/admin/feedback/:id/erase`, `feedback-bans`. | P1 / Фаза 2A |
| **FR-CNT-04** | Разграничение публичного и клиентского/организационного контента по `tenant_id` и `visibility`. | **Новое.** | P1 / Фаза 2B |

---

## 4.6 Управление тематикой, таксономией и конфигурацией отрасли (`FR-CFG-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-CFG-01** | В **Фазе 2A (MVP)** — строго **read-only** чтение активной таксономии и конфигурации отрасли (`industry/taxonomy.ts`, `industry/topics.json`, `industry/selection.ts`) через API/MCP (**L1**). | **Новое (`OD-05`).** | P0 / Фаза 2A |
| **FR-CFG-02** | Реестр отраслей (`industries` в БД) и управляемая в БД версионируемая таксономия (`draft -> validated -> published`): категории, темы (`topics`), теги, синонимы, сущности, `SELECTION.thresholds` с фолбэком на `industry/*` и JSON-экспортом/импортом. | **Новое (`OD-05`).** | P0 / Фаза 2C |
| **FR-CFG-03** | Валидация целостности таксономии (`config.validate`, **L1**) перед публикацией новой версии. | **Новое.** | P0 / Фаза 2C |
| **FR-CFG-04** | Применение изменений таксономии и переключение отрасли строго через **L2 (`dry_run` + `approval_id`)** или **L3 (Human-Only)** при удалении активных категорий/тем. | **Новое.** | P0 / Фаза 2C |

---

## 4.7 Управление IMS-модулями и доменными сущностями (`FR-MOD-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-MOD-01** | Статическая компиляция модулей (`site/modules/`) + runtime feature-flags в БД с обязательными **preflight-проверками** (миграции, зависимости, `draining` очередей `pg-boss`), интроспекция и **L3 (Human-Only)** переключение. **Не входит в первый MVP (Фаза 2A).** | **Существует частично:** каркас в `packages/backend/src/modules.ts` (`site/modules/*.ts` пусты `[]`). **Новое (`OD-06`).** | P1 / Фаза 2D |
| **FR-MOD-02** | Управление организациями и стейкхолдерами (`modules/ims-orgs`): черновики **L1 (`pending_review`)**, верификация/публикация **L3 (Human-Only)**. | **Новое.** | P0 / Фаза 2D |
| **FR-MOD-03** | Управление профессиями, ролями и навыками (`modules/ims-registry`): `occupations` (ESCO/O*NET/ISCO), `skills`, `occupation_skills`. | **Новое.** | P1 / Фаза 2D |
| **FR-MOD-04** | Управление сигналами спроса и разрывами компетенций (`modules/ims-intelligence`). | **Новое.** | P1 / Фаза 2D |
| **FR-MOD-05** | Управление образовательными программами, инициативами и траекториями (`modules/ims-programs`) с `human-in-the-loop`. | **Новое.** | P1–P2 / Фаза 2D |

---

## 4.8 Управление фоновыми заданиями, очередями и восстановлением (`FR-JOB-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-JOB-01** | Просмотр состояния прогонов, очередей, ошибок обработки и статистики `job_runs` / `fetch_runs` (**L1**). | **Существует:** `GET /api/admin/runs`. | P0 / Фаза 2A |
| **FR-JOB-02** | Перепостановка упавших материалов в очередь обработки (`ops.requeue_failed`): `<= 10` материалов — **L2 (`dry_run` + `approval_id`)**; `> 10` материалов — строго **L3 (Human-Only)**. | **Существует:** `POST /api/admin/processing/requeue`. **Новое:** батч-лимиты и L2/L3. | P0 / Фаза 2A |
| **FR-JOB-03** | Инспекция всех `pg-boss` очередей и `cron`-расписаний, а также безопасный триггер IMS-джобов. | **Новое.** | P1 / Фаза 2D |

---

## 4.9 Управление уведомлениями и доставками (`FR-NTF-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-NTF-01** | Просмотр и настройка каналов уведомлений (`notify_targets`: Feishu, DingTalk). Изменение активных целей доставки — **L3 (Human-Only)**. | **Существует:** `POST /api/admin/notify-targets/:key`. | P0 / Фаза 2A |
| **FR-NTF-02** | Разбор застрявших доставок (`deliveries` в статусе `unknown`) с явным выбором решения и `reason` (**L3 Human-Only**; автоматический ретрай `unknown` запрещён). | **Существует:** `POST /api/admin/deliveries/:id/resolve`. | P0 / Фаза 2A |
| **FR-NTF-03** | Шаблоны и расписания отраслевых KPI-дайджестов для ролей IMS. | **Новое.** | P2 / Фаза 2D |

---

## 4.10 Аудит, наблюдаемость и алерты (`FR-AUD-*`)

| ID | Требование | Текущее состояние vs Новое | Приоритет / Фаза |
|---|---|---|---|
| **FR-AUD-01** | Просмотр журнала аудита (`audit_log`) с фильтрацией по `actor`, `actor_type`, `operation`/`action`, `subject`, `result`, `request_id` и пагинацией (**L1**). | **Существует:** `GET /api/admin/audit`. **Новое:** расширенные фильтры и отображение `before`/`after` diff. | P0 / Фаза 2A |
| **FR-AUD-02** | **Append-only fail-closed аудит (`OD-07`):** защита таблицы `audit_log` от `UPDATE`/`DELETE` на уровне БД, опциональная hash-цепочка (`prev_hash`/`entry_hash` с честными гарантиями перезаписи), обязательное логирование отклонённых попыток (`result = 'rejected'`) и **откат транзакции (`ROLLBACK`) при сбое записи аудита на критических мутациях**. | **Существует частично:** базовая запись в `audit_log`. **Новое:** БД-защита, `actor_type`, `result`, `approval_ref`, hash-chain, fail-closed. | P0 / Фаза 2A |
| **FR-AUD-03** | Просмотр активных системных алертов (`collectFindings()` / `ops.alerts`: `now`/`today`/`later`) через API, Admin UI и MCP (**L1**). | **Существует частично:** `operations/alerts.ts`. **Новое:** структурированный endpoint и MCP-инструмент. | P0 / Фаза 2A |

---

## 4.11 Обязательный минимум Admin UI (Stage 2A Admin MSP MVP, `FR-UI-*`)

> Согласно **OD-08**, Stage 2 MVP **не является MCP-only**. Следующие разделы Admin UI (`apps/web`) являются обязательными для запуска Фазы 2A и строятся поверх единых сервисов `packages/backend` и контрактов `useUiLocale()` / `useT()`:

- **FR-UI-01 (System Overview):** стартовая панель здоровья API/БД/очередей, активных алертов `collectFindings()` и сводки статуса MCP-контура.
- **FR-UI-02 (Service Tokens & Revocation):** выпуск `service_tokens` (выбор fine-grained скоупов, TTL), **однократный показ секрета**, просмотр `last_used_at` и **мгновенный отзыв (`revoke`) без рестарта**.
- **FR-UI-03 (Audit Viewer):** журнал `audit_log` с фильтрацией по `actor`, `actor_type` (`human`/`agent`), `operation`, `result` (`success`/`rejected`), `request_id` и просмотром `before`/`after` diff.
- **FR-UI-04 (Approvals Queue):** очередь L2-заявок (`pending_human` в рамках цикла `dry_run -> human approval -> retry с approval_id`), отображение `dry_run` diff, параметров, обоснования агента (`reason`) и действия **Approve / Reject** (только для `actor_type = 'human'` в `/admin/approvals`).
- **FR-UI-05 (Settings & Read-Only Config):** управление настройками инстанса (`Settings`) и read-only просмотр активной конфигурации отрасли/таксономии (`Read-Only Config`, без секретов).
- **FR-UI-06 (Runs / Recovery):** просмотр `job_runs` / `fetch_runs`, запуск `requeue`, освобождение `receipts` и явный разбор `deliveries` в статусе `unknown`.
- **FR-UI-07 (Операционные разделы MVP):** **Sources**, **Models / Budgets**, **Content**, **Notifications / Feedback**, согласованные с единой политикой аудита и валидации.

---

## 5. Требования к авторизованному Admin & IMS MCP (`FR-MCP-*`)

> **Ключевое ограничение (`OD-01`):** Публичный `POST /api/mcp` остаётся строго анонимным и `read-only` (`readOnlyHint: true`). Admin & IMS MCP разворачивается на `POST /api/admin/mcp` (Streamable HTTP) + опциональном `stdio`-bridge (тонкий прокси без прямого доступа к БД).

### 5.1 Уровень L1 (Autonomous — read, preview, validate, draft)
- **FR-MCP-01 (`sources.list` / `sources.get` / `sources.preview`):** чтение списка источников, деталей, здоровья и `dry-run` предпросмотр парсинга.
- **FR-MCP-02 (`ops.overview` / `ops.runs_list` / `ops.alerts_list`):** чтение состояния очередей, прогонов, зависших квитанций, доставок и алертов `collectFindings()`.
- **FR-MCP-03 (`models.overview` / `selectbench.list`):** чтение статистики моделей, расходов `receipts`, лимитов `budgets` и результатов `SelectBench`.
- **FR-MCP-04 (`content.search` / `content.get_chain` / `feedback.list`):** поиск материалов, чтение цепочки обработки и обратной связи.
- **FR-MCP-05 (`audit.list` / `config.get` / `config.validate`):** чтение `audit_log`, read-only конфигурации отрасли/таксономии (Фаза 2A) и валидация конфига.
- **FR-MCP-06 (Черновики L1):** `sources.create` (`enabled: false` draft), `ims.upsert_draft` (`pending_review`, Фаза 2D).

### 5.2 Уровень L2 (`dry_run` + `approval_id` в `admin_approvals`)
> Канонический контракт всех L2-инструментов:
> 1) Агент вызывает инструмент с `dry_run: true`.
> 2) Сервер создаёт запись в `admin_approvals` (`status = 'pending_human'`) и возвращает `approval_id` + структурированный `diff`.
> 3) Человек (`actor_type = 'human'`) проверяет `diff` и одобряет/отклоняет заявку в Admin UI (`/admin/approvals`).
> 4) Агент повторяет вызов с `approval_id` (сервер проверяет `status === 'approved'`, TTL `approved_at`, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарно проставляет `used_at`).
> 5) Replay, подмена параметров, спуфинг актора и self-approval отклоняются (`403`/`409`/`422`).

- **FR-MCP-07 (`sources.update` / `sources.fetch_now`):** изменение параметров источника и принудительный сбор (с кулдауном 60 сек/источник).
- **FR-MCP-08 (`models.switch`):** переключение активной модели по этапам пайплайна.
- **FR-MCP-09 (`content.rerun` (1) / одиночная модерация / `ops.requeue_failed` `<= 10`):** точечный перезапуск обработки (1 материал), одиночная модерация (`visibility`/`seo`/`override`/`detach`/`merge`) и перепостановка упавших материалов в пределах лимита `<= 10`.
- **FR-MCP-10 (`ops.release_receipt` при `billed === false`):** освобождение неподтверждённо биллинговой квитанции.
- **FR-MCP-11 (`config.apply` / `config.rollback`, Фаза 2C):** изменение версионируемого конфига/таксономии (`config_sets`/`config_versions`).

### 5.3 Уровни L3 (Human-Only) и L0 (Forbidden for Agents)
- **FR-MCP-12 (L3 — Human-Only):** операции, которые агент **не может** выполнить самостоятельно (только через UI человеком): `sources.bulk_toggle`, `budgets.update`, `ops.requeue_failed > 10`, `notify.toggle_target`, `ops.resolve_delivery` (`unknown`), `ops.release_receipt` (`billed === true` | `null`), `feedback.erase`, массовое снятие публикаций, `modules.toggle` и `ims.publish` (Фаза 2D).
- **FR-MCP-13 (L0 — Forbidden for Agents):** технически заблокировано для `actor_type = 'agent'` даже при наличии любых токенов: выпуск/отзыв `service_tokens` (`iam.manage_token`), управление пользователями/ролями, чтение/запись `.env` и секретов, изменение/удаление `audit_log`, произвольный SQL/DDL.
