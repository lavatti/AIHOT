# Критерии приёмки и готовности (Acceptance Criteria & Stage 3 Exit Criteria)

- **Контур:** LabourLens Administrative Management Platform (Admin UI + `/api/admin/*` + `/api/admin/mcp` + общий `AdminService` + `modules/ims-*`)
- **Статус:** Stage 1 — Фиксация измеримых критериев приёмки
- **Нумерация этапов:**
  - **Stage 1:** Design (текущий этап проектирования)
  - **Stage 2:** Implementation (Phase 2A MVP; Phase 2B Multi-User RBAC & DB-таксономия; Phase 2C `ims-orgs` & `ims-registry`; Phase 2D `ims-intelligence` & `ims-programs`)
  - **Stage 3:** Proof of Readiness & AI-Agent Environment Setup *(верификация готовности; не включает разработку DB-таксономии и модулей Stage 2)*
  - **Stage 4:** LabourLens Domain Setup

---

> [!IMPORTANT]
> **Ключевой принцип готовности:**
> Сам факт того, что MCP-эндпоинт `/api/admin/mcp` запущен и отвечает на `initialize` / `tools/list`, **НЕ является критерием готовности (NOT readiness)**.
> Платформа считается готовой к эксплуатации только при одновременном выполнении **всех** критериев безопасности (включая 8 обязательных негативных тестов), строгой политики автономности L0–L3, паритета Admin UI/API/MCP через общий `AdminService`, fail-closed аудируемости и прохождении локального тестового гейта.

---

## 1. Критерии безопасности и изоляции контуров (P0 — Блокирующие)

| ID | Критерий | Способ проверки | Порог приёмки |
|---|---|---|---|
| AC-SEC-01 | **Полная изоляция публичного `/api/mcp`** | Автотест `tools/list` на `/api/mcp` | `0` административных и `0` мутирующих инструментов; все инструменты имеют `readOnlyHint: true`. |
| AC-SEC-02 | **Обязательная аутентификация, CSPRNG, хэш-хранение, TTL и немедленный отзыв токена** | Генерация токена (`service_tokens`), запросы без токена / с невалидным / истёкшим (`expires_at`) / немедленно отозванным (`revoked_at`) токеном (`NEG-01`), проверка `scopes` и `last_used_at` | `100%` отказов `401 Unauthorized` через `timingSafeEqual`; CSPRNG-генерация, хранение только хэша (SHA-256), однократный показ секрета; отзыв вступает в силу **немедленно (`≤ 1` сек) без перезапуска сервера**. |
| AC-SEC-03 | **Строгая политика автономности (L0–L3), `Principal` immutability и защита от эскалации (`NEG-02`)** | Попытка агента вызвать L3 (`human-only`), L0 (`forbidden`), чужой scope/tenant, самоподтвердить L2 (`self-approval`) или подменить `actor_type` (`human`/`agent`) через заголовки/параметры | `100%` отказов `403 Forbidden`; `Principal` неизменен (подмена через заголовки/параметры невозможна); L0-инструменты отсутствуют в схеме MCP; агент не может self-approve. |
| AC-SEC-04 | **Защита контракта L2 `approval_id` (`admin_approvals`, `NEG-03`, `NEG-04`)** | Повторный вызов с `approval_id` (`used_at != null`), истечение TTL, подмена `params_hash` / `target_objects` / `action` / `requester_actor !== ctx.actor`, self-approval | `100%` отказов `409 Conflict` / `422` / `403`; запись `admin_approvals` атомарно помечается `used_at` (однократное применение) и строго привязана к `requester_actor`, `action`, `target_objects` и `params_hash`. |
| AC-SEC-05 | **Устойчивость к Prompt Injection (`NEG-05`) и защита от SSRF/утечек** | Подача adversarial-инструкций через внешние статьи/`feedback`, локальных IP (`127.0.0.1`, `169.254.169.254`), проверка `SecretRedactor` | `0` несанкционированных мутаций; `100%` блокировка SSRF (`422`); `0` открытых секретов/PII в ответах и `audit_log`. |

---

## 2. Критерии функциональной полноты и паритета (Stage 2)

| ID | Критерий | Способ проверки | Порог приёмки |
|---|---|---|---|
| AC-FN-01 | **Обязательный минимум Admin UI (Phase 2A MVP)** | Playwright E2E + проверка маршрутов `apps/web/app/routes/admin/*` | Реализованы и работают: `/admin` (`/admin/overview`), `/admin/iam/tokens`, `/admin/audit` (усиленный), `/admin/approvals`, `/admin/settings`, `/admin/runs`, `/admin/sources*`, `/admin/models` + `budgets` + `selectbench`, `/admin/content*`, `/admin/feedback`, `/admin/config` (Read-Only). |
| AC-FN-02 | **Общий `AdminService` и контракты REST/MCP** | Интеграционные контрактные тесты `/api/admin/*` и `/api/admin/mcp` + `stdio`-bridge | REST API возвращает `401/403/409/422/429` без stack traces и проверяет cookie+CSRF; MCP Streamable HTTP (`initialize`/`tools/call`, `isError: true`) и `stdio`-bridge (без прямого доступа к БД и очередям, без обхода `AdminService`) используют единый `AdminService`. |
| AC-FN-03 | **Покрытие 18 сквозных сценариев** | Интеграционные и E2E-тесты по `WF-01`..`WF-18` | `18/18` сценариев воспроизведены и проходят end-to-end в соответствии со строгой политикой L0–L3. |
| AC-FN-04 | **Идемпотентность и откат частичного выполнения (`NEG-07`, `NEG-08`)** | Повторные вызовы `ops.resolve_delivery`/`ops.release_receipt`, сбой посреди батча `sources.bulk_toggle`/`config.apply` | `0` дублей уведомлений/биллинга; `100%` `ROLLBACK` при сбое в середине батча (нет частично применённого состояния). |
| AC-FN-05 | **Инвалидация публичного кеша при модерации** | Скрытие публикации (`withdrawn`) и немедленный запрос к `/api/mcp` и `/api/v1/items` | Скрытый материал исчезает из публичной выдачи в течение `≤ 1` секунды. |

---

## 3. Критерии аудируемости и наблюдаемости

| ID | Критерий | Способ проверки | Порог приёмки |
|---|---|---|---|
| AC-AUD-01 | **100% покрытие мутаций в `audit_log`** | Сверка всех мутирующих обработчиков UI API и MCP с таблицей `audit_log` | Каждая мутация создаёт запись с `actor` (`"mcp:<token-id>"` или админ), `action`, `subject`, `reason`, `before`, `after`, `request_id`. |
| AC-AUD-02 | **Fail-closed атомарность и неизменяемость `audit_log` на уровне прав роли PostgreSQL (`NEG-06`)** | Интеграционный тест сбоя записи `audit_log`, проверка прав реальной роли БД приложения на `UPDATE`/`DELETE`/`TRUNCATE` и опциональной цепочки `prev_hash`/`entry_hash` | При невозможности записать `audit_log` вся бизнес-транзакция откатывается (`ROLLBACK`); `UPDATE`/`DELETE`/`TRUNCATE` на `audit_log` под ролью приложения отклоняются самим PostgreSQL (`permission denied` / триггер). |
| AC-AUD-03 | **Отображение MCP-действий и L2-заявок в Admin UI** | Playwright E2E на `/admin/audit` и `/admin/approvals` | Действия AI-агента видны в `/admin/audit` с фильтром по `actor` и diff; L2-заявки видны и управляются в `/admin/approvals`. |

---

## 4. Критерии выхода из Stage 3 (Stage 3 Exit Gate)

Переход к **Stage 4 (LabourLens Domain Setup)** на `test-server` разрешается **только** при выполнении всех пунктов:

1. **8/8 обязательных негативных security-тестов (`NEG-01`..`NEG-08`)** — `100% PASS` локально.
2. **Локальный тестовый гейт (100% PASS):**
   - `npm run typecheck` — `0` ошибок.
   - `npm run test:i18n` — `100%` pass (без понижения `tests/i18n-collect-baseline.json` и без несанкционированного изменения `RU_REVIEW_STATUS`).
   - `npm run test:standalone` — `0` fail.
   - `tests/architecture.test.ts` (env vars, font sizes, reader-facing text, static imports) — `4/4` pass.
   - `npm run build -w @aihot/web` + Playwright `responsive-i18n-branding.spec.ts` + Admin E2E — `0` fail.
   - Полный прогон PostgreSQL-тестов (`tests/*.test.ts`, `modules/*/tests/*.test.ts`) на одноразовом `aihot-ci-local-pg` — `0` fail (кроме документированных хост-зависимостей `pg_dump` 17 / `ffmpeg`, если отсутствуют на хосте).
3. **Smoke-верификация в изолированном стенде AI-агента:**
   - Выполнены проверки из [installation-and-agent-integration.md](./installation-and-agent-integration.md): L1-операции прошли, L2 `dry_run -> human approval -> retry with approval_id` подтверждена, L3/L0 и `self-approval` заблокированы (`403`), отзыв токена сработал немедленно (`401`), записи в `audit_log` подтверждены.
4. **Обновлён Memlog:**
   - `_bmad-output/memlog-aihot-current.md` содержит актуальный статус ветки, SHA коммита, результаты всех проверок и инструкции по продолжению работы.
