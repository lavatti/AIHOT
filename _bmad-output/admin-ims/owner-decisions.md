# Final Owner Decision Sheet (OD-01 .. OD-08) — Пакет решений Stage 1

- **Инициатива:** LabourLens / AIHOT — Administrative Management Platform (BMAD Stage 1)
- **Базовое состояние кода:** `lavatti/AIHOT`, ветка `test-server` @ `f9dbade`
- **Статус пакета:** **Owner Approved** *(Platform Owner: `OD-01..OD-08: APPROVED`, `Stage 2A: AUTHORIZED`)*
- **Назначение документа:** Финальный лист решений для Platform Owner по **OD-01..OD-08**, фиксирующий рекомендации BMAD, последствия, риски, влияние на Фазу 2A, открытые вопросы и точный состав **Stage 2**.

---

## 0. Статусная модель решений

- **`BMAD Reviewed`** — техническая, архитектурная и security-проверка BMAD завершена; замечания учтены в спецификации.
- **`Pending Owner Approval`** — решение подготовлено и ожидает утверждения / отклонения / условий от Platform Owner.
- **`Owner Approved`** — **устанавливается ИСКЛЮЧИТЕЛЬНО Platform Owner** при подписании настоящего документа.

> Текущий статус всех пунктов **OD-01..OD-08**: **`Owner Approved`** (`Stage 2A: AUTHORIZED`).

---

## 1. Сводная таблица решений (OD-01 .. OD-08)

| ID | Тема решения | Рекомендация BMAD | Статус | Целевая фаза |
|---|---|---|---|---|
| **OD-01** | Транспорт Admin & IMS MCP | **Гибрид:** `POST /api/admin/mcp` (Streamable HTTP в `apps/api`) + опциональный локальный `stdio`-bridge (строго HTTP-прокси, **без прямого доступа к БД**), TLS, rate limiting, VPN/IP allowlist. | **Pending Owner Approval (BMAD Reviewed)** | **Stage 2 (Фаза 2A MVP)** |
| **OD-02** | Аутентификация и жизненный цикл токенов | Таблица `service_tokens` в БД: SHA-256 хеши, fine-grained скоупы, TTL (`expires_at`), мгновенный отзыв (`revoked_at`) без рестарта, однократный показ секрета, безопасный bootstrap. | **Pending Owner Approval (BMAD Reviewed)** | **Stage 2 (Фаза 2A MVP)** |
| **OD-03** | RBAC и совместимость с single-admin | Аддитивный слой `Principal` + fine-grained скоупы + 100% обратная совместимость с `ADMIN_PASSWORD` (`admin@local`); **строгое разделение `Human` vs `AI-Agent`**. | **Pending Owner Approval (BMAD Reviewed)** | **Stage 2 (Фаза 2A MVP)** *(multi-user RBAC — 2B)* |
| **OD-04** | Границы автономности агента и L2-контракт | Политика `L1 / L2 / L3 / L0`: `L1` (read/preview/validate/draft), `L2` (`dry_run: true` → `admin_approvals` `pending_human` + `approval_id` + `diff` → human approval в `/admin/approvals` → retry с `approval_id`), `L3` (Human-Only), `L0` (запрещено). | **Pending Owner Approval (BMAD Reviewed)** | **Stage 2 (Фаза 2A MVP)** |
| **OD-05** | Версионирование таксономии и конфига отрасли | В **Фазе 2A (MVP)** таксономия **read-only**; версионируемая DB-таксономия (`draft -> validated -> published`, откат, JSON-экспорт/импорт) переносится в **Фазу 2C**. Ядро остаётся industry-agnostic. | **Pending Owner Approval (BMAD Reviewed)** | **2A (read-only) → 2C (DB)** |
| **OD-06** | Включение/отключение модулей (`modules/ims-*`) | Статическая компиляция (`site/modules/`) + будущие runtime feature-flags с preflight-проверками. **Не входит в первый MVP** (относится к **Фазе 2D**). | **Pending Owner Approval (BMAD Reviewed)** | **Фаза 2D** *(не в MVP)* |
| **OD-07** | Неизменяемость и хранение `audit_log` | **Append-only `audit_log` с защитой на уровне БД** (`UPDATE`/`DELETE` запрещены для app-роли) + опциональная hash-цепочка с честными гарантиями + логирование `rejected` попыток + **fail-closed** откат при сбое. | **Pending Owner Approval (BMAD Reviewed)** | **Stage 2 (Фаза 2A MVP)** |
| **OD-08** | Точный состав Stage 2 MVP | **Admin MSP MVP (НЕ MCP-only!)**: Vertical Slice (`AdminService`, `Principal`, `service_tokens`, `audit_log`, `admin_approvals`, `Sources`, UI `tokens`/`approvals`/`audit`, Admin MCP, автотесты `NEG-01..NEG-08`) + остальные разделы 2A. | **Pending Owner Approval (BMAD Reviewed)** | **Stage 2 (Фаза 2A MVP)** |

---

## 2. Детализация решений (OD-01 .. OD-08)

### OD-01: Транспорт и развёртывание Admin & IMS MCP
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Определение сетевого транспорта, изоляции периметра и способа подключения ИИ-агентов к административному MCP-контуру.
2. **Рекомендация BMAD:** Гибридная схема: защищённый `POST /api/admin/mcp` (Streamable HTTP в `apps/api`, строго изолированный от публичного анонимного `POST /api/mcp`) + опциональный локальный `stdio`-bridge для клиентов без поддержки HTTP Bearer auth. Обязательны TLS, отдельная аутентификация (`service_tokens`), отдельный rate limiting и VPN/IP allowlist в production. **Прямой доступ `stdio`-bridge к PostgreSQL или `pg-boss` запрещён.**
3. **Существенные последствия выбора:**
   - Вся бизнес-логика, политики `L1/L2/L3/L0`, валидация и аудит исполняются в одном месте (`apps/api` + `packages/backend`), без дублирования доступа к БД.
   - Публичный `POST /api/mcp` остаётся полностью анонимным и `readOnlyHint: true` без риска утечки админ-инструментов.
4. **Риски и ограничения:**
   - При неправильной настройке reverse-proxy/TLS в staging/prod возрастает риск перехвата Bearer-токена или обхода IP allowlist.
   - Локальный `stdio`-bridge добавляет небольшую задержку HTTP-проксирования, но исключает прямые подключения к БД с рабочих станций.
5. **Влияние на Фазу 2A:** Прямое — входит в Vertical Slice Фазы 2A (`POST /api/admin/mcp` + опциональный HTTP-прокси `stdio`-bridge).
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов нет. Параметры rate limiting (рекомендуемо 120 req/min на токен, `OQ-06`) финализируются при сборке 2A.

---

### OD-02: Аутентификация и жизненный цикл токенов
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Выбор модели хранения, выпуска, проверки и отзыва токенов доступа для ИИ-агентов и автоматизации.
2. **Рекомендация BMAD:** Таблица `service_tokens` в PostgreSQL: хранение исключительно SHA-256 хешей (проверка через `crypto.timingSafeEqual`), fine-grained скоупы, обязательный TTL (`expires_at`), мгновенный отзыв (`revoked_at`) без рестарта контейнеров, однократный показ секрета при создании/ротации и безопасный механизм первичного bootstrap (без вечных статических паролей агентов в `.env`).
3. **Существенные последствия выбора:**
   - Компрометация одного токена локализуется набором его скоупов и мгновенно пресекается через `/admin/iam/tokens` без перезапуска `apps/api`.
   - Потерянный оператором токен нельзя восстановить — требуется перевыпуск/ротация.
4. **Риски и ограничения:**
   - Проверка `revoked_at` и `expires_at` на каждом запросе добавляет легковесный lookup в БД (нивелируется индексом по хешу/ID).
   - Без строгого L0-запрета для агентов на `iam.manage_token` существовал бы риск самовыпуска токенов (закрывается в `OD-03`/`OD-04`).
5. **Влияние на Фазу 2A:** Прямое — таблица `service_tokens` и экран `/admin/iam/tokens` являются обязательной частью Vertical Slice Фазы 2A.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов нет.

---

### OD-03: RBAC и совместимость с текущим Single-Admin режимом
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Внедрение идентификации субъектов (`Human` vs `AI-Agent`) и скоупов без поломки существующей админки `ADMIN_PASSWORD`.
2. **Рекомендация BMAD:** Аддитивный слой `Principal` со строгим разделением **`Human` (`actor_type = 'human'`) vs `AI-Agent` (`actor_type = 'agent'`)** (неизменяемым из payload) и fine-grained скоупами (`sources:read`, `sources:write`, `runs:read`, `runs:manage`, `models:write`, `content:moderate`, `audit:read`, `approvals:decide` и др.). Существующий вход по `ADMIN_PASSWORD` (`admin@local` в `packages/backend/src/admin/auth.ts`) полностью сохраняется при `MULTI_TENANT=false` и маппится на `super_admin` (`actor_type = 'human'`). Полноценная multi-user / multi-tenant модель (`tenants`, `users`, `tenant_memberships`) выделяется в Фазу 2B.
3. **Существенные последствия выбора:**
   - Нулевая регрессия для существующих cookie-сессий `aihot_admin`, CSRF и `123` backend-тестов.
   - Чёткое разделение прав человека и агента на уровне сервиса с первого дня Фазы 2A.
4. **Риски и ограничения:**
   - До Фазы 2B все люди-операторы используют общий вход `admin@local` (отсутствует персональный аудит между несколькими людьми).
   - Необходима строгая проверка в `AdminService`, чтобы ни один endpoint не принимал `actor_type` из тела запроса.
5. **Влияние на Фазу 2A:** Прямое — единый `Principal` является фундаментом `AdminService`, `audit_log` и `admin_approvals` в Vertical Slice Фазы 2A.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов нет. Детали nullable `tenant_id` (`OQ-11`) относятся к Фазе 2B.

---

### OD-04: Границы автономности ИИ-агента и канонический L2-контракт (`approval_id`)
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Определение 4-уровневой политики автономности агента (`L1 / L2 / L3 / L0`) и канонического контракта подтверждения L2-операций через `approval_id` (`admin_approvals`).
2. **Рекомендация BMAD:** Жёсткая 4-уровневая политика:
   - **L1 (Autonomous):** чтение (`read`), `previewSource`, `config.validate`, создание черновиков (`sources.create` с `enabled: false` draft).
   - **L2 (Dry-Run + Mandatory Separate Human Approval — канонический контракт `approval_id`):**
     1) Агент вызывает инструмент с `dry_run: true`.
     2) Сервер создаёт запись в `admin_approvals` (`status = 'pending_human'`) и возвращает `approval_id` + структурированный `diff`.
     3) Человек (`actor_type = 'human'`, `approvals:decide`) просматривает `diff` и одобряет/отклоняет заявку в Admin UI (`/admin/approvals`).
     4) Агент повторяет операцию с передачей `approval_id` (сервер проверяет `status === 'approved'`, TTL `approved_at`, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарно проставляет `used_at`).
     5) Повторное использование (`replay`), подмена параметров (`params_hash` / `action` / `target_objects`), спуфинг актора (`requester_actor !== ctx.actor`) и самоподтверждение (`self-approval`) отклоняются с `403`/`409`/`422`.
   - **L3 (Human-Only):** `sources.bulk_toggle`, `budgets.update`, `ops.requeue_failed > 10`, `ops.resolve_delivery` (`unknown`), `ops.release_receipt` (`billed === true | null`), `notify.toggle_target`, `feedback.erase`, массовое снятие публикаций, управление модулями и публикация верифицированных профилей.
   - **L0 (Forbidden for Agents):** выпуск/отзыв `service_tokens`, чтение/запись `.env` и секретов, модификация/удаление `audit_log`, произвольный SQL/DDL.
3. **Существенные последствия выбора:**
   - Исключается возможность тихих или самоподтверждённых мутаций со стороны ИИ-агента (`sources.update`, `sources.fetch_now`, `models.switch`, `content.rerun`, одиночная модерация, `ops.requeue_failed <= 10`, `ops.release_receipt` при `billed === false`).
   - Единый контракт `approval_id` (`admin_approvals`) упрощает реализацию, тестирование (`NEG-03`, `NEG-04`) и аудит.
4. **Риски и ограничения:**
   - Операции L2 требуют присутствия человека в `/admin/approvals`, что ограничивает скорость полностью автономных циклов.
   - При изменении состояния объекта между `dry_run` и повторным вызовом с `approval_id` операция отклоняется (`409`), требуя нового `dry_run`.
5. **Влияние на Фазу 2A:** Прямое — таблица `admin_approvals`, политика `L1/L2/L3/L0`, экран `/admin/approvals` и негативные тесты `NEG-02..NEG-04` входят в Vertical Slice Фазы 2A.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов нет. Точные числовые пороги (`requeue_failed` = 10, кулдаун `fetch_now` = 60 сек, `OQ-06`) уточняются перед стартом сборки 2A.

---

### OD-05: Версионирование таксономии и источника правды конфига отрасли
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Выбор способа хранения и редактирования отраслевой таксономии (`industry/taxonomy.ts`, `industry/topics.json`, `industry/selection.ts`) в MVP и последующих фазах.
2. **Рекомендация BMAD:** В **Фазе 2A (MVP)** таксономия и конфиг отрасли остаются **read-only** через API/MCP (`GET /api/admin/config`, `config.get`). Перенос таксономии в версионируемые таблицы БД (`config_sets`, `config_versions`: `draft -> validated -> published`, откат, JSON-экспорт/импорт и фолбэк на `industry/*`) реализуется в **Фазе 2C**. Архитектура ядра остаётся строго industry-agnostic.
3. **Существенные последствия выбора:**
   - Фаза 2A не рискует сломать `tests/architecture.test.ts`, статические импорты `industry/*` и кэши `apps/worker`.
   - Полноценное редактирование таксономии через UI/MCP откладывается до Фазы 2C.
4. **Риски и ограничения:**
   - До завершения Фазы 2C любые изменения таксономии требуют правки файлов конфигурации и деплоя.
   - В Фазе 2C потребуется надёжная инвалидация кэша между `apps/api` и `apps/worker`.
5. **Влияние на Фазу 2A:** Упрощает и ускоряет Фазу 2A — в MVP входит только безопасный экран **Read-Only Config** и L1-чтение без мутаций таксономии.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов для Фазы 2A нет. Детали кэш-инвалидации (`OQ-11`) решаются в Фазе 2C.

---

### OD-06: Безопасное включение и отключение модулей (`modules/ims-*`)
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Подход к управлению доменными модулями (`modules/ims-*`) и их включению/отключению в runtime.
2. **Рекомендация BMAD:** Статическая компиляция модулей через `site/modules/` (сохраняющая `npm run typecheck`, SSR-роутинг и `ModuleDeclaration`), дополненная в **Фазе 2D** runtime feature-flags в БД с обязательными preflight-проверками (миграции, зависимости, `draining` очередей `pg-boss`) и L3 (Human-Only) переключением. **Управление модулями не входит в первый MVP (Фаза 2A).**
3. **Существенные последствия выбора:**
   - Исключается риск падения `apps/worker` и `apps/web` из-за динамического отключения модулей на раннем этапе.
   - Чёткое разделение ядра MSP (2A) и отраслевых IMS-модулей (2D).
4. **Риски и ограничения:**
   - До Фазы 2D включение нового модуля требует пересборки/деплоя с обновлением `site/modules/`.
   - В Фазе 2D некорректный `draining` `pg-boss` может блокировать отключение модуля до завершения фоновых задач.
5. **Влияние на Фазу 2A:** Положительное — снижает объём и риски Фазы 2A за счёт исключения runtime-управления модулями из MVP.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов для Фазы 2A нет. Контракт `draining` (`OQ-11`) уточняется в Фазе 2D.

---

### OD-07: Неизменяемость и хранение `audit_log`
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Гарантии целостности, полноты и fail-closed поведения журнала аудита `audit_log`.
2. **Рекомендация BMAD:** Append-only `audit_log` с защитой на уровне БД (запрет `UPDATE`/`DELETE` для роли приложения через права роли и/или триггер), опциональная hash-цепочка (`prev_hash -> entry_hash`) с честным документированием её границ (защищает от компрометации приложения, но не от суперпользователя БД без внешнего WORM-якоря), обязательное логирование отклонённых попыток (`result = 'rejected'`, включая невалидные `approval_id`, с защитой от лог-флуда) и **fail-closed** откат транзакции (`ROLLBACK`) при сбое записи аудита на критических мутациях.
3. **Существенные последствия выбора:**
   - Ни одна критическая мутация не может завершиться успешно без подтверждённой записи в `audit_log`.
   - Попытки атак (эскалация привилегий, replay/tampering `approval_id`) становятся видимыми в **Audit Viewer**.
4. **Риски и ограничения:**
   - При деградации или блокировке таблицы `audit_log` критические мутации будут отклоняться (`500`), что требует мониторинга доступного места и производительности БД.
   - Абсолютная защита от субъекта с правами суперпользователя БД возможна только при подключении внешнего WORM-хранилища.
5. **Влияние на Фазу 2A:** Прямое — fail-closed обёртка `audit_log`, защита от `UPDATE`/`DELETE`, экран `/admin/audit` и тест `NEG-06` входят в Vertical Slice Фазы 2A.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов для Фазы 2A нет. Политика ретеншена и внешнего WORM-якоря (`OQ-10`) не блокирует старт 2A.

---

### OD-08: Точный состав Stage 2 MVP (Admin MSP MVP)
- **Статус:** **Pending Owner Approval (BMAD Reviewed)**
1. **Краткое содержание решения:** Фиксация точного объёма первого релиза Stage 2 (Фаза 2A) и порядка его инкрементальной сборки.
2. **Рекомендация BMAD:** Полноценный **Admin MSP MVP (НЕ MCP-only!)**, разделённый на **Vertical Slice (первый инкремент)** и **остальные разделы 2A**:
   - **Phase 2A Vertical Slice (приоритет №1):** общий `AdminService` (`packages/backend` + Zod в `packages/contracts`), `Principal` (`Human` vs `AI-Agent`), `service_tokens`, fail-closed `audit_log`, `admin_approvals`, домен `Sources`, Admin UI (`tokens` `/admin/iam/tokens`, `approvals` `/admin/approvals`, `audit` `/admin/audit`), Admin MCP (`POST /api/admin/mcp` + опциональный `stdio`-bridge), а также автоматические тесты, демонстрирующие L1 draft source, L2 `dry_run -> approval -> retry`, отказ на L0/L3, мгновенный отзыв токена и `NEG-01..NEG-08`.
   - **Остальные разделы Фазы 2A (следующий инкремент поверх Vertical Slice):** System Overview, Settings, Runs / Recovery, Models / Budgets, Content, Notifications / Feedback, Read-Only Config.
3. **Существенные последствия выбора:**
   - Ранний сквозной прогон Vertical Slice доказывает безопасность, UI-контроль и работоспособность MCP до масштабирования на все остальные домены 2A.
   - Человек-оператор получает полный контрольный и операционный минимум Admin UI одновременно с подключением агента.
4. **Риски и ограничения:**
   - Объём Фазы 2A шире, чем «только MCP», что увеличивает время до полного закрытия 2A, но снижает операционные риски за счёт единого `AdminService` и обязательного UI-контроля.
   - Все новые экраны UI обязаны соблюдать `useUiLocale()` / `useT()` без снижения `tests/i18n-collect-baseline.json`.
5. **Влияние на Фазу 2A:** Определяет саму структуру, критерии приёмки и порядок реализации Фазы 2A.
6. **Наличие открытых вопросов, блокирующих реализацию:** Блокирующих вопросов нет.

---

## 3. Оставшиеся открытые вопросы (не блокирующие старт 2A)

1. **Числовые пороги и rate-limits (`OQ-06`):** точные лимиты батчей (`ops.requeue_failed` = 10, `sources.bulk_toggle`), кулдаун `fetch_now` (рекомендуемо 60 сек/источник) и квоты rate limiting для `/api/admin/mcp` (рекомендуемо 120 req/min на токен) финализируются при реализации Фазы 2A.
2. **Политика ретеншена и внешнего якоря для `audit_log` (`OQ-10`):** срок горячего хранения в БД (например, 180–365 дней), процедура архивации и регламент экспорта hash-цепочки во внешнее WORM-хранилище.
3. **Детали Фаз 2B, 2C, 2D (`OQ-11`):** точная схема nullable `tenant_id` для legacy-таблиц (2B), формат JSON-экспорта и механизм инвалидации кэша таксономии между `apps/api` и `apps/worker` (2C), контракт `draining` очередей `pg-boss` перед отключением модуля (2D).

---

## 4. Зависимости и инфраструктурные ограничения

- **Внутренние зависимости Stage 2:**
  - Фаза **2A (MVP)** зависит от выделения общего `AdminService` из `apps/api/src/routes/admin.ts` в `packages/backend` и общих Zod-схем в `packages/contracts`, чтобы REST Admin UI и `/api/admin/mcp` разделяли единую бизнес-логику, политику `L1/L2/L3/L0` и fail-closed аудит.
  - Фаза **2B (RBAC & Tenancy)** опирается на слой `Principal` из Фазы 2A.
  - Фазы **2C (DB-таксономия)** и **2D (Module Management & IMS)** опираются на `dry_run -> approval_id` + `Approvals Queue` + `audit_log` из Фазы 2A и тенантность из Фазы 2B.
- **Инфраструктурные ограничения (`AGENTS.md`):**
  - Вся верификация и тесты выполняются строго локально (Node `v22.x` + одноразовый RAM-Postgres `postgres:17-alpine`) до единичного `git push` в `lavatti/AIHOT` (`test-server`), без циклов отладки через GitHub Actions.
  - Проектно-специфичные данные `LabourLens` (`industry/`, `site/`) не должны попадать в `origin/main` и не настраиваются до завершения Stage 3.

---

## 5. Точный состав Stage 2

- **Фаза 2A — Admin MSP MVP (первый релиз Stage 2):**
  - **Vertical Slice (инкремент 1):** Shared `AdminService`, `Principal` (`Human` vs `AI-Agent`), `service_tokens`, fail-closed `audit_log`, `admin_approvals` (`approval_id`), `Sources`, Admin UI (`tokens`, `approvals`, `audit`), Admin MCP (`POST /api/admin/mcp` + опциональный `stdio`-bridge), автоматические тесты (L1 draft source, L2 `dry_run -> approval -> retry`, отказ на L0/L3, мгновенный отзыв токена, `NEG-01..NEG-08`).
  - **Остальные разделы Фазы 2A (инкремент 2):** System Overview, Settings, Runs / Recovery, Models / Budgets, Content, Notifications / Feedback, Read-Only Config.
- **Фаза 2B — Multi-User RBAC & Tenant Isolation:** `tenants`, `users`, `tenant_memberships`, изоляция данных по `tenant_id` / `organization_id` при сохранении `MULTI_TENANT=false`.
- **Фаза 2C — Версионируемая DB-таксономия и конфиг отрасли:** перенос таксономии и порогов в БД (`draft -> validated -> published`), откат, JSON-экспорт/импорт, фолбэк на `industry/*`.
- **Фаза 2D — Управление модулями и доменные модули IMS:** runtime feature-flags с preflight-проверками для `site/modules/` + реализация `modules/ims-orgs`, `modules/ims-registry`, `modules/ims-intelligence`, `modules/ims-programs`.

---

**«Platform Owner: OD-01…OD-08 — approve / reject / approve with conditions; Stage 2A — authorized / not authorized».**
