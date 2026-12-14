# Нефункциональные требования: Admin & IMS Platform и Admin/IMS MCP

- **Инициатива:** BMAD Stage 1 — LabourLens Administrative Management Platform
- **Роли:** John (Product Manager) & Sofia (Product Owner)
- **Статус:** **Pending Owner Approval (Reviewed by BMAD)** (ревизия Stage 1 по пакету `OD-01..OD-08`)
- **Источники:** [owner-decisions.md](./owner-decisions.md), [scope-and-boundaries.md](./scope-and-boundaries.md), [audit-and-approval-policy.md](./audit-and-approval-policy.md), [automation-autonomy-policy.md](./automation-autonomy-policy.md)

---

## 1. Безопасность (Security)

- **NFR-SEC-01 (Строгое разделение MCP-контуров и гибридный транспорт):** Публичный эндпоинт `POST /api/mcp` (`apps/api/src/routes/mcp.ts`) обязан оставаться строго анонимным и `read-only` (`readOnlyHint: true`). Административный MCP разворачивается на отдельном `POST /api/admin/mcp` (Streamable HTTP) с TLS, отдельным rate limiting и ограничением периметра (VPN/IP allowlist в prod). Опциональный локальный `stdio`-bridge работает исключительно как тонкий HTTP-клиент и **не имеет прямого доступа к БД**.
- **NFR-SEC-02 (Аутентификация `service_tokens`):** Доступ к `POST /api/admin/mcp` разрешён только по Bearer-токену из таблицы `service_tokens`: хранение исключительно SHA-256 хешей, проверка через `crypto.timingSafeEqual`, обязательный TTL (`expires_at`), **мгновенный отзыв (`revoked_at`) без рестарта**, показ секрета **один раз** при создании, безопасный bootstrap.
- **NFR-SEC-03 (Разделение `Human` vs `AI-Agent` и fine-grained скоупы):** Каждый `Principal` имеет неизменяемый извне `actor_type` (`human` \| `agent`) и набор fine-grained скоупов (по доменам и операциям). Операции уровня **L0** (управление токенами, секретами, `audit_log`, SQL/DDL) и **L3** (human-only) технически заблокированы для `actor_type = 'agent'` с возвратом `403 Forbidden`.
- **NFR-SEC-04 (Изоляция тенантов и организаций, Фаза 2B+):** В мульти-тенантном режиме все выборки и мутации обязаны фильтроваться по `tenant_id` (и `organization_id`), полученным исключительно из аутентифицированного `Principal`. Передача чужого `tenant_id` или подмена `actor_type` в payload игнорируется или отклоняется с `403`.
- **NFR-SEC-05 (Валидация входных данных и защита от утечек):** Все параметры API и MCP-инструментов валидируются строгими схемами `Zod`. Ошибки возвращаются в структурированном виде (`401/403/409/422`) без стектрейсов, значений `.env`, токенов и строк подключения к БД; все ответы и аудит-снимки проходят через `SecretRedactor`.
- **NFR-SEC-06 (SSRF и защита внешнего сбора):** Все операции создания/предпросмотра источников через API/MCP обязаны проходить через SSRF/private-network проверки (`packages/backend/src/sources/`).
- **NFR-SEC-07 (Защита PII):** Персональные данные (`feedback`, `users`, `stakeholders`, `enrollments`) не должны попадать в публичный `/api/mcp`, `/api/v1/*`, RSS или открытые логи; `feedback.erase` (удаление PII) относится к уровню **L3 (Human-Only)**.
- **NFR-SEC-08 (8 обязательных негативных тестов безопасности `NEG-01..NEG-08` + контракты REST API и MCP — Stage 3 Gate):** Готовность платформы в Stage 3 не может быть подтверждена без успешного прохождения всех 8 негативных тестов и контрактных проверок REST API / MCP:
  1. **NEG-01 — Token Revocation:** Запрос без токена, с невалидным, истёкшим или мгновенно отозванным `service_token` (`/admin/iam/tokens`) → `401 Unauthorized` (`≤ 1` сек, без рестарта сервера).
  2. **NEG-02 — Privilege Escalation:** Попытка эскалации привилегий (`actor_type = 'agent'` вызывает L3 human-only, L0, операцию вне своих `scopes`/`tenant_id` или пытается `self-confirm` L2-заявку) → `403 Forbidden` + запись `rejected` в `audit_log`.
  3. **NEG-03 — Approval Replay:** Повторное использование одноразового `approval_id` после успешного выполнения L2-операции (`used_at` уже проставлен) или с истёкшим `approved_at` TTL → `409 Conflict` / `403 Forbidden`, нулевая повторная мутация.
  4. **NEG-04 — Parameter Tampering / Actor Spoofing after `dry_run`:** Подмена параметров (`params_hash`), `target_objects`, операции `action` или актора (`requester_actor !== ctx.actor`) при повторном вызове с `approval_id` после `dry_run` → `403 Forbidden` / `409 Conflict` / `422 Unprocessable Entity`, нулевая мутация.
  5. **NEG-05 — Prompt Injection:** Внешние данные (статьи, `feedback`) с adversarial-инструкциями не могут инициировать L2/L3 мутацию без отдельного human approval, обойти RBAC/L0 или раскрыть секреты (`SecretRedactor`), а SSRF-векторы (`127.0.0.1`, `169.254.169.254`, приватные подсети) блокируются (`422`).
  6. **NEG-06 — `audit_log` Fail-Closed Rollback:** Сбой записи в `audit_log` откатывает критическую бизнес-транзакцию (`ROLLBACK` → `500`), а `UPDATE`/`DELETE` по `audit_log` отклоняются на уровне БД.
  7. **NEG-07 — Idempotency Violation:** Повторный запрос с тем же `idempotency_key` или повторный перевод уже закрытого состояния (`delivery_resolve`, `receipt_release`) не создаёт дублирующих побочных эффектов (`409` или детерминированный ответ).
  8. **NEG-08 — Partial Execution Rollback:** Ошибка на N-м элементе батчевой операции откатывает всю атомарную транзакцию (`ROLLBACK`), исключая частично применённое состояние в БД.
  - **REST API Contract & MCP Contract Coverage:** Строгая Zod-валидация входов, структурированные ошибки (`401/403/409/422`) без утечек стектрейсов/секретов и изоляция публичного `POST /api/mcp` (`0` админ-инструментов, везде `readOnlyHint: true`).

---

## 2. Производительность и масштабируемость (Performance)

- **NFR-PRF-01 (Ограничение размера батчей):** Пакетные операции через MCP (`sources.bulk_toggle`, `ops.requeue_failed`, модерация) ограничены жёстким лимитом размера батча (`Zod .max()`), превышение которого отклоняется с `422` до выполнения.
- **NFR-PRF-02 (Rate Limiting и кулдауны):** На `POST /api/admin/mcp` действует отдельный rate-limit (отдельно от `/api/auth/password`, где лимит `10` попыток / IP / 15 мин), а на `sources.fetch_now` — кулдаун на источник (рекомендуемо 60 сек).
- **NFR-PRF-03 (Асинхронность тяжёлых операций):** Длительные операции (`fetch_now`, `rerun`, импорт датасетов, пересчёт разрывов компетенций) не выполняются синхронно в HTTP/MCP-запросе — они ставят задачу в `pg-boss` и возвращают `job_id`.
- **NFR-PRF-04 (Таймауты предпросмотра):** `previewSource` / `previewStoredSource` укладываются в жёсткий сетевой таймаут.

---

## 3. Надёжность и отказоустойчивость (Reliability)

- **NFR-REL-01 (Жёсткая политика L1/L2/L3/L0 и канонический контракт `approval_id`):** Все L2-операции обязаны проходить цикл: (1) вызов с `dry_run: true` → создание записи `admin_approvals` (`pending_human`) и возврат `approval_id` + структурированного `diff`; (2) проверка `diff` и одобрение/отклонение человеком (`actor_type = 'human'`) в Admin UI (`/admin/approvals`); (3) повторный вызов операции с `approval_id` (сервер проверяет `status === 'approved'`, TTL `approved_at`, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарно проставляет `used_at`). Replay, подмена параметров, спуфинг актора и self-approval отклоняются (`403`/`409`/`422`).
- **NFR-REL-02 (Идемпотентность и транзакционность):** Мутации в БД и публикация доменных событий (`EngineHooks.emit()`) выполняются в единой транзакции PostgreSQL; повторный вызов идемпотентных операций не создаёт дубликатов.
- **NFR-REL-03 (Сохранность инварианта `deliveries`):** Доставки уведомлений в статусе `unknown` **не** подлежат автоматическому ретраю — разбор выполняется человеком (**L3**) через `resolveDelivery` с указанием решения и `reason`.
- **NFR-REL-04 (Бюджетный предохранитель LLM):** Все LLM-шаги проходят через `modelRoute()`, `receipts` и `budgets` с освобождением зависших квитанций (`releaseReceipt`: L2 при `billed === false`, L3 при `billed === true` | `null`).

---

## 4. Наблюдаемость (Observability)

- **NFR-OBS-01 (Сквозной `request_id`):** Каждый запрос к API и `/api/admin/mcp` получает уникальный `request_id`, прокидываемый в логи Fastify, в `audit_log` и в ответ при ошибке.
- **NFR-OBS-02 (Единый контур метрик):** Задачи, инициированные через Admin UI, MCP или модули `modules/ims-*`, фиксируются в `job_runs`, `fetch_runs`, `receipts` и отображаются в **Runs / Recovery**.
- **NFR-OBS-03 (Алерты):** Системные аномалии (падающие источники, зависшие квитанции, сбои очередей) агрегируются через `collectFindings()` (`now`/`today`/`later`) и отображаются в **System Overview** и `ops.alerts_list`.

---

## 5. Аудируемость (Auditability — OD-07)

- **NFR-AUD-01 (Fail-closed 100% покрытие мутаций):** Ни одна мутирующая операция (через Admin UI, REST API или Admin MCP) не может изменить состояние БД в обход `audit_log`. При сбое записи в `audit_log` на критической мутации транзакция **обязательно откатывается (`ROLLBACK`)**.
- **NFR-AUD-02 (Формат записи аудита):** Каждая запись в `audit_log` содержит: `actor`, `actor_type` (`human` \| `agent` \| `system`), `operation` / `action`, `subject` / `resource`, `reason`, `before` и `after` (JSONB после `SecretRedactor`), `result` (`success` \| `rejected` \| `conflict` \| `failed`), `approval_ref`, `request_id`.
- **NFR-AUD-03 (Append-only защита и честные гарантии hash-цепочки):** Таблица `audit_log` защищена от `UPDATE`/`DELETE` на уровне роли БД / триггера. При включении опциональной hash-цепочки (`prev_hash` -> `entry_hash`) обеспечивается tamper-evidence против компрометации приложения, с честным документированием того, что абсолютная защита от суперпользователя БД требует внешнего WORM-якоря.
- **NFR-AUD-04 (Логирование отклонённых попыток):** Отклонённые критичные попытки (`403`/`409`/`422`, невалидный `approval_id` — replay, подмена параметров, actor spoofing, self-approval, попытки L0/L3 со стороны агента) фиксируются в `audit_log` с `result = 'rejected'` (с защитой от лог-флуда).

---

## 6. Обратная совместимость и обязательный Admin UI минимум (Backward Compatibility & MSP)

- **NFR-CMP-01 (Zero-Regression для `MULTI_TENANT=false`):** При `MULTI_TENANT=false` вход по `ADMIN_PASSWORD` (`admin@local`), существующие маршруты `/api/admin/*`, UI `/admin/*` и все `412+` standalone / `123` backend тестов продолжают работать без изменений контракта.
- **NFR-CMP-02 (Обязательный минимум Admin UI в Фазе 2A):** Релиз Stage 2A не считается полным без веб-экранов **System Overview**, **Service Tokens & Revocation**, **Audit Viewer**, **Approvals Queue**, **Settings**, **Runs / Recovery**, **Sources**, **Models / Budgets**, **Content**, **Notifications / Feedback**, **Read-Only Config**.
- **NFR-CMP-03 (Фолбэк таксономии и пустые `site/modules/`):** До Фазы 2C таксономия работает в read-only режиме поверх `industry/*`; при пустых `site/modules/*.ts` (`[]`) ядро не требует наличия IMS-таблиц в БД.

---

## 7. Отраслевая независимость (Industry-Agnosticism)

- **NFR-IND-01 (Отсутствие отраслевого хардкода в ядре):** Ядро (`packages/contracts`, `packages/backend`, `apps/api`, `apps/worker`, `apps/web`) и Admin/IMS MCP не содержат захардкоженных сущностей, тегов, источников или промптов конкретной отрасли.
- **NFR-IND-02 (Разделение `origin/main` и доменных веток):** Механизмы Admin MSP MVP, RBAC, DB-таксономии и каркас `modules/ims-*` проектируются как универсальная часть платформы без утечки доменных данных LabourLens (`industry/`, `site/`).
- **NFR-IND-03 (Локализация UI vs Контент):** Все новые экраны Admin UI (включая обязательный минимум Фазы 2A) строго соблюдают разделение UI-локали (`useUiLocale()`, `useT()`, `RU_ALL` в `packages/contracts/src/locales/ru-all.ts`) и контент-локали (`useLocale()`), проходя `npm run test:i18n` без снижения baseline.
