# Open Questions and Assumptions: Факты, допущения и открытые вопросы

- **Инициатива:** LabourLens / AIHOT — Administrative Management Platform (BMAD Stage 1)
- **Базовое состояние кода:** `lavatti/AIHOT`, ветка `test-server` @ `f9dbade`
- **Статус:** **Pending Owner Approval (Reviewed by BMAD)** (ревизия Stage 1 по пакету `OD-01..OD-08`)
- **Связанные документы:** [product-brief.md](./product-brief.md), [scope-and-boundaries.md](./scope-and-boundaries.md), [owner-decisions.md](./owner-decisions.md)

---

## 1. Подтверждённые факты о текущей кодовой базе (`test-server` @ `f9dbade`)

Все утверждения ниже проверены непосредственно в файлах репозитория:

1. **Публичный MCP (`apps/api/src/routes/mcp.ts`):**
   - Работает по адресу `POST /api/mcp` как remote Streamable HTTP, stateless, без аутентификации, с аннотациями `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`.
   - Поддерживает чтение новостей, поиска, горячих тем, историй, периодических отчётов и `abilities` подключённых `serverModules()`.
2. **Авторизация в админке (`packages/backend/src/admin/auth.ts`):**
   - Использует `ADMIN_PASSWORD` (минимум 12 символов), `SESSION_SECRET`, HMAC-SHA256 и `timingSafeEqual`.
   - Создаёт/обновляет единственного пользователя `PASSWORD_ADMIN = "admin@local"` в `admin_users` и хранит хешированные сессии в `admin_sessions` (cookie `aihot_admin`, `SESSION_DAYS = 30`, CSRF-токен).
   - Колонка `role` была удалена миграцией `0051_drop_unused_state.sql`; RBAC отсутствует.
3. **Аудит (`audit_log`):**
   - В БД существует таблица `audit_log`, фиксирующая `actor`, `action`, `subject`, `reason`, `before`, `after`, `request_id` для ручных операций через админку.
4. **Отраслевая конфигурация и таксономия (`industry/`, `site/`):**
   - Настройки хранятся в статических файлах: `industry/taxonomy.ts`, `industry/topics.json`, `industry/english.ts`, `industry/selection.ts`, `site/site.ts`.
   - Таблица `topics` в БД была удалена миграцией `0045_drop_topics.sql`.
   - В `industry/taxonomy.ts` и `industry/sources.json` на текущем коммите всё ещё присутствуют legacy AI-сущности и сиды.
5. **Модульная система (`modules/`, `site/modules/`):**
   - Платформа поддерживает архитектуру плагинов (`ServerModule`, `WebModule`, изолированные миграции, очереди `ModuleQueue<T>`, `EngineHooks`).
   - Фактически на `f9dbade` каталог `modules/` содержит только `modules/tsconfig.json`, а `site/modules/{index,server,web}.ts` экспортируют пустые массивы `[]`.
6. **Инфраструктурные и процессные ограничения (`AGENTS.md`):**
   - Аккаунт `lavatti` использует GitHub Free tier; частые пуши и отладка через GitHub Actions запрещены (требуется Local-First Gate перед пушем).
   - Portainer staging (`192.168.222.177:3080`) собирается напрямую из `https://github.com/lavatti/AIHOT.git#test-server`.

---

## 2. Явные допущения (Explicit Assumptions)

Следующие положения **не являются фактами текущего кода**, а приняты как рабочие допущения для реализации Stage 2 и верификации Stage 3:

- **A-01 (Единый сервисный слой для Admin UI и Admin MCP):** Предполагается, что операции Фазы 2A (Admin MSP MVP) будут реализованы через выделение общих сервисных функций в `packages/backend` и общих Zod-схем в `packages/contracts`, чтобы веб-админка (`/api/admin/*`) и `/api/admin/mcp` разделяли единую валидацию, политику `L1/L2/L3/L0` и fail-closed аудит.
- **A-02 (Совместимость с MCP-клиентами через гибридный транспорт):** Предполагается, что ИИ-агенты подключаются либо напрямую к `POST /api/admin/mcp` (Streamable HTTP с `Authorization: Bearer <token>`), либо через опциональный локальный `stdio`-bridge, работающий строго как HTTP-прокси без прямого доступа к БД (`OD-01`).
- **A-03 (Single-admin + сервисные токены на Фазе 2A):** Предполагается, что в Фазе 2A (MVP) платформой управляют доверенные операторы (`ADMIN_PASSWORD` / `actor_type = 'human'`) и контуры ИИ-агентов (`service_tokens` / `actor_type = 'agent'`), а полноценная multi-user регистрация и изоляция тенантов реализуются в Фазе 2B.
- **A-04 (Обратимость через `Approvals Queue`, fail-closed аудит и бэкапы):** Предполагается, что на Фазе 2A достаточной защитой от ошибок является связка: канонический L2-контракт `approval_id` (`dry_run: true` → `admin_approvals` `pending_human` → одобрение в `/admin/approvals` → повторный вызов с `approval_id` и атомарным `used_at`), `before`/`after` JSONB в append-only fail-closed `audit_log` и регулярные бэкапы Postgres.
- **A-05 (Независимость Stage 4 LabourLens Domain Setup):** Предполагается, что очистка AI-сущностей и наполнение данными LabourLens (Phase 0 из `industry-target-architecture.md`) выполняются строго в Stage 4 — после завершения и доказательства готовности универсальной платформы в Stage 2–3.

---

## 3. Вопросы Stage 1 с рекомендациями BMAD (`OD-01..OD-08` — Pending Owner Approval)

Следующие вопросы из первичного списка Stage 1 имеют **согласованные рекомендации BMAD** и ожидают финального утверждения Владельца платформы (подробности в [owner-decisions.md](./owner-decisions.md)):

- **OQ-01 → Рекомендация BMAD (`OD-01`, Pending Owner Approval (Reviewed by BMAD)):** Гибрид (`POST /api/admin/mcp` + опциональный `stdio`-bridge без прямого доступа к БД) с TLS, отдельной auth, rate limiting и VPN/IP allowlist.
- **OQ-02 → Рекомендация BMAD (`OD-02`, Pending Owner Approval (Reviewed by BMAD)):** Таблица `service_tokens` в БД (SHA-256 хеши, fine-grained скоупы `domain:action`, TTL, мгновенный отзыв без рестарта, показ секрета 1 раз, безопасный bootstrap).
- **OQ-03 → Рекомендация BMAD (`OD-03`, Pending Owner Approval (Reviewed by BMAD)):** Аддитивная модель `Principal` со строгим разделением `Human` vs `AI-Agent`, fine-grained скоупами и полной совместимостью с `ADMIN_PASSWORD` (`admin@local`).
- **OQ-04 → Рекомендация BMAD (`OD-07`, Pending Owner Approval (Reviewed by BMAD)):** Append-only `audit_log` с защитой на уровне БД (`UPDATE`/`DELETE` запрещены для app-роли), опциональной hash-цепочкой с честными гарантиями перезаписи, логированием `rejected` попыток и fail-closed откатом критических мутаций.
- **OQ-05 → Рекомендация BMAD (`OD-04`, Pending Owner Approval (Reviewed by BMAD)):** Жёсткая 4-уровневая политика `L1/L2/L3/L0` с каноническим контрактом `approval_id` (`dry_run: true` → `/admin/approvals` → повторный вызов с `approval_id` и `used_at`) для L2 и каноническим распределением (`sources.create` draft `enabled: false` = L1; `sources.update`/`fetch_now`/одиночная модерация/`content.rerun` = L2; `sources.bulk_toggle`/`budgets.update`/`ops.requeue_failed > 10` = L3).
- **OQ-07 → Рекомендация BMAD (`OD-05`, Pending Owner Approval (Reviewed by BMAD)):** В Stage 2 MVP (Фаза 2A) конфиг/таксономия остаются read-only; версионируемое хранение в БД (`config_sets`, `config_versions` с откатом и JSON-экспортом/импортом) вынесено в Фазу 2C.
- **OQ-08 → Рекомендация BMAD (`OD-06`, Pending Owner Approval (Reviewed by BMAD)):** Статическая сборка модулей (`site/modules/`) + будущие runtime feature-flags с preflight-проверками в Фазе 2D (не в первом MVP).
- **OQ-09 → Рекомендация BMAD (`OD-08`, Pending Owner Approval (Reviewed by BMAD)):** Полноценный **Admin MSP MVP** (не MCP-only!), включающий обязательный минимум Admin UI (System Overview, Service Tokens & Revocation, Audit Viewer, Approvals Queue, Settings, Runs/Recovery + Sources, Models/Budgets, Content, Notifications/Feedback, Read-Only Config).

---

## 4. Оставшиеся открытые вопросы (Remaining Open Questions)

1. **OQ-06 (Числовые пороги и rate-limits для Фазы 2A):**
   - Точные значения лимитов батчей для `sources.bulk_toggle` и `ops.requeue_failed`, точный порог перехода из L1/L2 в L3, а также квоты rate limiting для `POST /api/admin/mcp` (рекомендуемо 120 req/min на токен, кулдаун `fetch_now` — 60 сек) финализируются перед реализацией Фазы 2A.
2. **OQ-10 (Политика ретеншена и внешнего якоря `audit_log`):**
   - Срок горячего хранения `audit_log` в PostgreSQL (например, 180–365 дней), регламент архивации и необходимость периодической выгрузки контрольных сумм hash-цепочки во внешнее WORM-хранилище.
3. **OQ-11 (Технические детали Фаз 2B, 2C, 2D):**
   - Конкретная схема nullable `tenant_id` для legacy-таблиц (2B), протокол инвалидации кэша таксономии между `api` и `worker` (2C) и контракт `draining` очередей `pg-boss` при отключении модуля (2D) уточняются в рамках соответствующих фаз Stage 2.
