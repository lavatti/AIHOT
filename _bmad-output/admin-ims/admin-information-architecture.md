# Информационная архитектура Административной платформы управления (Admin & IMS Platform)

- **Автор:** Sally (UX Designer) при участии Amelia (Developer — проверка реализуемости)
- **Статус:** Stage 1 — Проектирование (без правок кода)
- **Контекст:** [industry-management-audit.md](../industry-management-audit.md), [admin-ims-mcp-proposal.md](../admin-ims-mcp-proposal.md), [apps/web/app/routes/admin/layout.tsx](../../apps/web/app/routes/admin/layout.tsx), [apps/web/app/routes.ts](../../apps/web/app/routes.ts)

---

## 1. Принципы информационной архитектуры

1. **Единый источник истины на базе общего `AdminService` и общих правил безопасности:**
   - **Admin Web UI (`/admin/*`)** — визуальная диагностика, разбор инцидентов, человеческое подтверждение (human approval) для L2-операций (`dry_run` diff), выполнение L3-операций (human-only), управление токенами и контентом.
   - **Admin REST API (`/api/admin/*`, `/api/ims/*`)** — транзакционное ядро, обслуживающее как SSR/CSR-интерфейс админки (cookie-сессия + CSRF), так и сервисные вызовы.
   - **Admin & IMS MCP (`/api/admin/mcp`)** — строго изолированный, авторизованный канал для AI-агентов (Bearer-токен + RBAC-скоупы + строгая политика автономности L0–L3), **полностью отделённый** от публичного анонимного read-only MCP (`/api/mcp`).
   - **Общий сервисный и защитный слой (`packages/backend` → `AdminService`):** все три поверхности (UI, REST API и MCP) обращаются к одному и тому же `AdminService` и подчиняются единым правилам безопасности: Zod-валидация (`packages/contracts`), RBAC и `tenantScope`, `SecretRedactor`, SSRF-защита, fail-closed запись в `audit_log` в одной транзакции с мутацией, а также единый реестр уровней автономности (L0–L3) и двухфазного подтверждения L2.
2. **Аудит существующих маршрутов `/admin/*` (`apps/web/app/routes/admin/*` и `apps/web/app/routes.ts`):**
   - На текущий момент в `routes.ts` зарегистрированы:
     - `/admin` (`routes/admin/index.tsx` — сейчас редирект на `/admin/sources`), `/admin/login` (`routes/admin-login.tsx`)
     - `/admin/content` (`content.tsx`), `/admin/content/:id` (`content-item.tsx`)
     - `/admin/sources` (`sources.tsx`), `/admin/sources/new` (`source-new.tsx`), `/admin/sources/:id` (`source.tsx`)
     - `/admin/feedback` (`feedback.tsx`)
     - `/admin/runs` (`runs.tsx`)
     - `/admin/models` (`models.tsx`), `/admin/selectbench` (`selectbench.tsx`), `/admin/selectbench/:runId` (`selectbench-run.tsx`)
     - `/admin/settings` (`settings.tsx`)
     - `/admin/audit` (`audit.tsx`)
     - Подключаемая оболочка модулей `ModulePage.admin` (`routes/admin/module-layout.tsx`, сейчас `[]`).
   - Навигация `apps/web/app/routes/admin/layout.tsx` (`Контент` и `Система`) и счётчики внимания (`AdminNavCounts`: `sources`, `feedback`, `runs`) сохраняются и расширяются без поломки существующего UX.
3. **Разделение контуров (Безопасность по умолчанию):**
   - Публичный `/api/mcp` не получает ни одного административного или мутирующего инструмента.
   - Любая мутация через UI, API или MCP проходит через единый `AdminService` и атомарно фиксируется в `audit_log` (fail-closed: при сбое записи аудита транзакция откатывается).

---

## 2. Единая нумерация этапов (Stages 1–4)

| Этап | Название | Содержание и границы |
|---|---|---|
| **Stage 1** | **Design (Проектирование)** | Архитектура, IA, workflows, политика автономности, модель безопасности, критерии приёмки и стратегия тестирования (без правок кода). |
| **Stage 2** | **Implementation (Реализация)** | Разработка платформы в отраслево-независимом виде по функциональным фазам:<br>• **Phase 2A (MVP):** `AdminService`, защищённый `/api/admin/mcp`, сервисные токены + немедленный отзыв, обязательный минимум Admin UI (см. раздел 3), fail-closed `audit_log`, L2 `dry_run -> human approval -> retry with approval_id` (`admin_approvals`).<br>• **Phase 2B:** Multi-User RBAC и изоляция тенантов (`tenant_id`).<br>• **Phase 2C:** Динамический реестр отраслей и версионируемая DB-таксономия/конфигурация.<br>• **Phase 2D:** Управление модулями (`modules.toggle`) и доменные модули IMS (`modules/ims-orgs`, `modules/ims-registry`, `modules/ims-intelligence`, `modules/ims-programs`). |
| **Stage 3** | **Proof of Readiness & AI-Agent Environment Setup** | Прохождение полного локального quality gate, 8 обязательных негативных security-тестов, настройка среды AI-агента (токены, скоупы, MCP-клиент) и smoke-учения с проверкой `audit_log`. *(Не включает разработку DB-таксономии или модулей — они относятся к Stage 2).* |
| **Stage 4** | **LabourLens Domain Setup** | Наполнение и настройка вертикали **LabourLens** (очистка AI-сущностей, источники рынка труда, таксономия, профессии/навыки, живой сбор) поверх готовой платформы Stage 2–3. |

---

## 3. Обязательный минимум Admin Web UI для Stage 2 MVP (Phase 2A)

Для ввода платформы в эксплуатацию в **Phase 2A (MVP)** Admin Web UI обязан включать следующие маршруты (поверх и в дополнение к существующим `apps/web/app/routes/admin/*`):

| Раздел MVP | Маршрут UI | Статус относительно текущего кода | Назначение в Stage 2 MVP |
|---|---|---|---|
| **1. System Overview** | `/admin` (рендерит System Overview напрямую; `/admin/overview` — алиас) | Эволюция `index.tsx` | Сводка здоровья системы: алерты (`now`/`today`/`later`), сбойные источники, зависшие `receipts`, `unknown` доставки, ожидающие L2-одобрения, расходы LLM за период. |
| **2. Service Tokens & Revocation** | `/admin/iam/tokens` | Новый маршрут (L3 human-only) | Выпуск сервисных/MCP-токенов (одноразовый показ секрета), форма создания с выбором fine-grained скоупов (`domain:action`) и отображением матрицы ограничений автономности **L0–L3**, просмотр метаданных (`prefix`, `scopes`, `tenantScope`, `last_used_at`, `expires_at`) и **немедленный отзыв** (`revoked_at = NOW()` без перезапуска сервера). |
| **3. Audit Log Viewer (усиленный)** | `/admin/audit` | Расширение существующего `audit.tsx` | Неизменяемая лента `audit_log` с фильтрами (`actor` включая `mcp:<token-id>`, `actor_type`: `human`/`agent`, `action`, `result`: `success`/`rejected`, `subject`, `request_id`, диапазон дат) и визуальным `before`/`after` JSON-diff. |
| **4. Dangerous / L2 Approval Queue** | `/admin/approvals` | Новый маршрут (L3 human-only) | Очередь заявок `pending_human` в `admin_approvals` от AI-агентов (фаза `dry_run`): отображение `approval_id`, `requester_actor`, операции (`action`), `params_hash`, затронутых объектов (`target_objects` / `diff`), `TTL`, кнопки **Approve** (перевод заявки в `approved` для повторного вызова с `approval_id`) и **Reject**. |
| **5. Admin Settings Management** | `/admin/settings` | Расширение существующего `settings.tsx` | Управление настройками админки, `contact-qr`, каналами уведомлений (`notify_targets` с маскированием секретов) и параметрами безопасности. |
| **6. Task Diagnostics & Recovery** | `/admin/runs` | Расширение существующего `runs.tsx` | Мониторинг `pg-boss` (13 очередей), 22 cron-расписаний (`job_runs`), зависшие `receipts` (L3/L2 release), `unknown` доставки (L3 resolve), ошибки обработки и `requeue`. |
| **7. Sources & Runs** | `/admin/sources`, `/admin/sources/new`, `/admin/sources/:id` | Существующие маршруты | Список источников с фильтрами (`health`, `kind`, `isolated`), создание, `Preview (dry-run)`, `Fetch now`, история прогонов `fetch_runs`. |
| **8. Models & Budgets** | `/admin/models`, `/admin/selectbench`, `/admin/selectbench/:runId` | Существующие + расширение бюджетов | Матрица LLM-этапов, графики расходов, SelectBench, управление дневными/месячными лимитами `budgets`. |
| **9. Content & Pipeline Recovery** | `/admin/content`, `/admin/content/:id` | Существующие маршруты | Поиск материалов, инспекция `contentChain`, `visibility`, `seo`, `override`, `rerun`, `detach`, слияние историй (`story_merge`). |
| **10. Notifications & Feedback** | `/admin/feedback` (+ `deliveries` в `/admin/runs`, `notify_targets` в `/admin/settings`) | Существующие маршруты | Разбор жалоб `feedback`, необратимое удаление PII (`erase`, L3), управление `feedback_bans`, статус и разрешение доставок. |
| **11. Read-Only Config View** | `/admin/config` (или read-only вкладка в `/admin/settings`) | Новый read-only экран | Просмотр активной конфигурации отрасли (`industry/` и `site/`, пороги `SELECTION`, активные модули) с обязательным редактированием секретов через `SecretRedactor`. *(Динамическое редактирование DB-таксономии добавляется в Phase 2C).* |

---

## 4. Матрица доменов: UI vs API vs MCP (через единый `AdminService`)

| # | Домен IA | Текущее состояние в `routes/admin/*` | Admin Web UI (`/admin/*`) | Admin REST API (`/api/admin/*`, `/api/ims/*`) | Admin & IMS MCP (`/api/admin/mcp`) |
|---|---|---|---|---|---|
| 1 | **Обзор системы** (System Overview) | `/admin` (`index.tsx` редирект) | **Phase 2A MVP:** `/admin` (рендерит System Overview напрямую, `/admin/overview` — алиас) — дашборд здоровья, алерты, расходы LLM, счётчик `pending_human` | `GET /api/admin/nav-counts`, `GET /api/admin/overview`, `GET /api/admin/runs`, `GET /api/health` | `ops.overview`, `ops.runs_list` (**L1**) |
| 2 | **Источники** (Sources) | `/admin/sources*` | Список, форма создания, **Preview (dry-run)**, `Fetch now`, массовые действия | `GET/POST /api/admin/sources`, `PATCH /api/admin/sources/:id`, `POST .../preview`, `POST .../fetch` | `sources.list`, `sources.get`, `sources.preview` (**L1**); `sources.create` (`enabled: false` черновик, **L1**); `sources.update`, `sources.fetch_now` (`dry_run -> human approval -> retry with approval_id`, **L2**); `sources.bulk_toggle` (**L3** human-only) |
| 3 | **AI-пайплайны и бюджеты** (Models & Budgets) | `/admin/models`, `/admin/selectbench*` | Матрица этапов, расходы, SelectBench, лимиты `budgets` | `GET /api/admin/models`, `POST /api/admin/models/:capability`, `PUT /api/admin/budgets/:service`, `GET/POST /api/admin/selectbench*` | `models.overview` (**L1**); `models.switch` (**L2**); `budgets.update` (**L3** human-only) |
| 4 | **Контент и события** (Content & Pipeline Recovery) | `/admin/content*`, `/admin/feedback` | Поиск, `contentChain`, `visibility`, `seo`, `override`, `rerun`, `detach`, `story_merge`, `feedback` | `GET /api/admin/content*`, `POST .../visibility`, `.../seo`, `.../override`, `.../rerun`, `.../detach`, `POST /api/admin/stories/merge`, `GET/PATCH /api/admin/feedback*`, `.../erase`, `.../feedback-bans*` | `content.search`, `content.get_chain`, `feedback.list` (**L1**); `content.rerun`, `content.moderate`, `events.correct`, `feedback.update` (**L2**); `feedback.erase` и массовое скрытие `> 10` за 5 мин (**L3** human-only) |
| 5 | **Конфигурация и таксономия** (Config & Taxonomy) | `/admin/settings` (частично) | **Phase 2A:** Read-Only Config view (`/admin/config`). **Phase 2C:** редактор версионируемой DB-таксономии | `GET /api/admin/config` (read-only), `GET/PUT /api/admin/settings`; **Phase 2C:** `/api/ims/industries/*`, `.../taxonomy` | `config.get`, `config.diff`, `config.validate` (**L1**); `config.apply`, `config.rollback` (**L2**, удаление активных категорий → **L3**) |
| 6 | **Модули IMS** (Modules — Phase 2D) | `ModulePage.admin` → `module-layout.tsx` | Динамические разделы `/admin/ims/*` (`ims-orgs`, `ims-registry`, `ims-intelligence`, `ims-programs`) | `/api/ims/orgs/*`, `/api/ims/skills/*`, `/api/ims/occupations/*`, `/api/ims/programs/*`, `/api/ims/initiatives/*` | `modules.list`, `ims.query` (**L1**); `ims.upsert_draft` (**L1 draft**); `ims.publish`, `modules.toggle` (**L3** human-only) |
| 7 | **Задачи и очереди** (Task Diagnostics & Recovery) | `/admin/runs` | Мониторинг `pg-boss`, 22 cron-расписания, `receipts`, `requeue` | `GET /api/admin/runs`, `POST /api/admin/receipts/:id/release`, `POST /api/admin/processing/requeue` | `ops.runs_list` (**L1**); `ops.release_receipt` (`billed === false`), `ops.requeue_failed` (`<= 10`) (**L2**); `ops.release_receipt` (`billed === true\|null`), `ops.requeue_failed` (`> 10`), `ops.resolve_delivery` (**L3** human-only) |
| 8 | **Уведомления и интеграции** (Notifications & Deliveries) | `/admin/settings`, `/admin/runs` | Настройка `notify_targets`, `contact-qr`, статус `deliveries`, разрешение `unknown` | `POST /api/admin/settings/contact-qr`, `POST /api/admin/notify-targets/:key`, `POST /api/admin/deliveries/:id/resolve` | `settings.overview`, `ops.runs_list` (**L1**); `notify.toggle_target`, `ops.resolve_delivery` (**L3** human-only) |
| 9 | **IAM, токены и одобрения** (IAM, Tokens & Approvals) | Сейчас только `/admin/login` | **Phase 2A MVP:** `/admin/iam/tokens` (создание с выбором скоупов и немедленный отзыв) и `/admin/approvals` (очередь L2-одобрений). **Phase 2B:** пользователи, роли, тенанты | `/api/admin/tokens` (`GET/POST/DELETE`), `/api/admin/approvals` (`GET`, `POST .../approve`, `.../reject`); **Phase 2B:** `/api/ims/iam/*` | `iam.manage_token` (**L0** запрещён агентам). Управление токенами и одобрение L2 (`approvals:decide`) через MCP запрещено (**L0/L3**); агент повторяет L2-инструмент с `approval_id` после одобрения в `/admin/approvals` |
| 10 | **Аудит и восстановление** (Audit & Recovery) | `/admin/audit` | **Phase 2A MVP:** усиленный `/admin/audit` (фильтры по `actor`, `actor_type`, `action`, `result`, `subject`, `request_id`, `before`/`after` diff) | `GET /api/admin/audit` | `audit.list` (**L1**) |

---

## 5. Навигационная модель и правила поверхностей (`AdminLayout`)

### 5.1. Группировка боковой панели (`apps/web/app/routes/admin/layout.tsx`)
Боковая панель (`w-[216px]` на desktop, горизонтальные пилюли на mobile) группируется в 4 логических блока:
1. **Операции (Operations):** `Обзор` (`/admin`, алиас `/admin/overview`), `Контент и события` (`/admin/content`), `Источники` (`/admin/sources`, бейдж `sources`), `Обратная связь` (`/admin/feedback`, бейдж `feedback`).
2. **AI и Пайплайны (AI & Pipelines):** `Задачи и очереди` (`/admin/runs`, бейдж `runs`), `Модели и бюджеты` (`/admin/models`), `SelectBench` (`/admin/selectbench`).
3. **Конфигурация и IMS (Config & IMS):** `Конфигурация (Read-Only)` (`/admin/config`), `Настройки` (`/admin/settings`), `Модули IMS` (`/admin/ims/*` в Phase 2D).
4. **Безопасность и Аудит (Governance):** `Одобрения (L2)` (`/admin/approvals`, бейдж `approvals`), `Токены и доступ` (`/admin/iam/tokens`), `Журнал аудита` (`/admin/audit`).

### 5.2. Распределение ответственности: UI vs API vs MCP

| Критерий | Admin Web UI | Admin REST API | Admin & IMS MCP |
|---|---|---|---|
| **Общее ядро** | Вызывает `AdminService` | Вызывает `AdminService` | Вызывает `AdminService` |
| **Аутентификация** | Cookie-сессия (`admin_sessions`) + `x-csrf-token` | Cookie + CSRF или сервисный Bearer-токен | Строго Bearer-токен (`timingSafeEqual`, мгновенная проверка `revoked_at`) |
| **L1 (Read / Preview / Validate / Draft)** | Да | Да | Да (в пределах `scopes` и `tenantScope`) |
| **L2 (`dry_run -> human approval -> retry with approval_id`)** | Человек просматривает `diff` в `/admin/approvals` и выносит решение | `POST /api/admin/approvals/:id/approve` (человек, `approvals:decide`) | Агент вызывает `dry_run: true` (сервер создаёт запись в `admin_approvals` и возвращает `approval_id` + `diff`), **не может** самоподтвердиться (`self-approval` запрещён), после одобрения человеком повторяет вызов с `approval_id` (сервер проверяет `status === 'approved'`, TTL, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарно помечает `used_at`) |
| **L3 (Human-only)** | Да (явное действие оператора в UI) | Да (только human-сессия) | **Запрещено для агентов** (`403 Forbidden`) |
| **L0 (Forbidden for Agents)** | Только для системных ролей (например, `super_admin` для токенов) | Только human `super_admin` | **Технически заблокировано / отсутствует в схеме MCP** |
