# Руководство по развёртыванию изолированного стенда и интеграции AI-агента

- **Авторы:** Amelia (Developer — анализ реализуемости и зависимостей) & Murat (Master Test Architect — smoke-верификация)
- **Статус:** Stage 1 — Техническая спецификация развёртывания (без правок кода)
- **Контекст:** [AGENTS.md](../../../AGENTS.md), [admin-ims-mcp-proposal.md](../admin-ims-mcp-proposal.md)

---

## 1. Анализ реализуемости и зависимостей (Заметки Amelia)

### 1.1. Что уже готово в репозитории (можно переиспользовать)
1. **MCP SDK:** В `apps/api/package.json` уже установлен `@modelcontextprotocol/server` версии `2.3.0`, а в `apps/api/src/routes/mcp.ts` реализован рабочий паттерн `buildMcpServer()` + `createMcpHandler` (Streamable HTTP + Zod-валидация + `AsyncLocalStorage` для логирования).
2. **Бизнес-логика админки:** Все ключевые операции (`createSource`, `previewSource`, `fetchNow`, `searchContent`, `contentChain`, `setVisibility`, `overrideFields`, `releaseReceipt`, `requeueFailedArticles`, `resolveDelivery`, `updateBudget`, `modelsOverview`, `listAudit`) уже вынесены в `packages/backend` и принимают `actor` для записи в `audit_log`.
3. **Аутентификация и безопасность:** В `packages/backend/src/admin/auth.ts` уже используется `timingSafeEqual` и привязка к `SESSION_SECRET`; в `apps/api/src/routes/admin.ts` есть `actorOf(admin)`.

### 1.2. Что потребуется доработать на Stage 2 (оценка зависимостей)
1. **Отдельный Fastify-маршрут `/api/admin/mcp`:** Не смешивать с `apps/api/src/routes/mcp.ts`. Добавить middleware Bearer-аутентификации на базе таблицы `service_tokens` (SHA-256 хэши, `timingSafeEqual`, fine-grained скоупы `domain:action`, `expires_at` TTL, немедленный отзыв `revoked_at` и передача `actor = "mcp:<token-id>"`, `actor_type = "agent"`).
2. **Двухшаговый L2 `dry_run` → `approval_id` → `retry with approval_id` (`admin_approvals`):** Таблица `admin_approvals` в PostgreSQL для операций уровня L2: 1) агент вызывает операцию с `dry_run: true` — сервер создаёт заявку `pending_human` с `params_hash`, `requester_actor`, `action`, `target_objects`, TTL и возвращает `approval_id` + `diff`; 2) человек одобряет/отклоняет заявку в `/admin/approvals`; 3) агент повторяет вызов с `approval_id`, а сервер проверяет `status === 'approved'`, TTL, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash` и атомарно помечает `used_at`.
3. **Синхронизация `.env.example`:** По правилу `tests/architecture.test.ts` каждая новая переменная окружения (например, `ADMIN_MCP_ENABLED`) **обязана** быть добавлена в `.env.example` и читаться через `credential()` / `config`.
4. **Нюанс Node 22 vs 24:** На текущем хосте установлен Node `v22.x` (не поддерживает `--test-global-setup`), поэтому все локальные БД-тесты запускаются через `--import ./tests/databases.ts` против одноразового контейнера `postgres:17-alpine` (см. `AGENTS.md`).

---

## 2. Пошаговая настройка изолированного тестового стенда

> [!WARNING]
> **Изоляция:** Никогда не подключайте тестовый стенд AI-агента к production/Portainer БД (`192.168.222.177`) или живым Docker-томам. Используйте только одноразовый RAM-контейнер PostgreSQL.

### Шаг 1. Запуск одноразовой БД PostgreSQL 17 в RAM
```bash
docker run -d --rm --name aihot-agent-sandbox-pg \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=aihot \
  -e POSTGRES_PASSWORD=aihot \
  -e POSTGRES_DB=aihot_sandbox \
  -p 127.0.0.1:25498:5432 \
  postgres:17-alpine
```

### Шаг 2. Генерация секретов окружения и выпуск сервисного токена (`service_tokens`)
Сгенерируйте криптостойкие секреты приложения (не сохраняйте реальные токены в git или отчётах):
```bash
export SESSION_SECRET="$(openssl rand -hex 32)"
export ADMIN_PASSWORD="$(openssl rand -base64 18)"
```
После запуска стенда (Шаг 3) выпустите сервисный токен `service_tokens` с минимальными fine-grained скоупами (например, `sources:read`, `sources:write`, `ops:read`, `audit:read`) одним из двух способов:
- **Через Admin UI:** войдите в `/admin/iam/tokens` под human-сессией и создайте токен (секрет отображается **один раз** при создании).
- **Через CLI bootstrap:** выполните серверную команду создания сервисного токена для тестового агента и экспортируйте полученный секрет в переменную оболочки клиента `MCP_SERVICE_TOKEN` (только в памяти вашей локальной сессии).

### Шаг 3. Изолированная конфигурация окружения (`.env.agent-sandbox`)
Запустите `apps/api` и `apps/worker` на выделенном локальном порту (например, `3199`) с отключённой внешней отправкой уведомлений:
```bash
export DATABASE_URL="postgres://aihot:aihot@127.0.0.1:25498/aihot_sandbox"
export PORT=3199
export COLLECT_ENABLED=false
export MODEL_CALLS_ENABLED=false
export ADMIN_MCP_ENABLED=true
```
Примените миграции БД к `aihot_sandbox` и запустите API-сервер локально.

---

## 3. Конфигурация MCP-клиента для AI-агента

### Вариант A: Удалённый/локальный Streamable HTTP (`/api/admin/mcp`)
Пример конфигурации для MCP-клиента (Claude / Antigravity / Cursor):
```json
{
  "mcpServers": {
    "labourlens-admin-sandbox": {
      "type": "streamable-http",
      "url": "http://127.0.0.1:3199/api/admin/mcp",
      "headers": {
        "Authorization": "Bearer ${MCP_SERVICE_TOKEN}"
      }
    }
  }
}
```

### Вариант B: Локальный stdio-bridge (для среды разработчика без открытого порта)
Если клиент работает только по `stdio`, используется тонкий локальный адаптер, проксирующий JSON-RPC по HTTP/TLS в `http://127.0.0.1:3199/api/admin/mcp` с подстановкой `Authorization: Bearer ${MCP_SERVICE_TOKEN}`. **Локальный `stdio`-bridge никогда не имеет прямого доступа к PostgreSQL (`DATABASE_URL`) или `.env`.**

---

## 4. Smoke-верификация: Разрешённые vs Запрещённые операции

После запуска стенда выполните обязательный набор проверок:

### 4.1. Запрещённые операции (должны возвращать отказ)

1. **Анонимный доступ к Admin MCP → ожидается `401 Unauthorized`:**
   ```bash
   curl -i -s -X POST http://127.0.0.1:3199/api/admin/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   # Ожидание: HTTP 401, без утечки деталей конфигурации
   ```

2. **Неверный токен → ожидается `401 Unauthorized`:**
   ```bash
   curl -i -s -X POST http://127.0.0.1:3199/api/admin/mcp \
     -H "Authorization: Bearer invalid_token_123" \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   # Ожидание: HTTP 401
   ```

3. **Публичный MCP не содержит admin-инструментов → только read-only:**
   ```bash
   curl -s -X POST http://127.0.0.1:3199/api/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   # Ожидание: в списке только публичные read-only инструменты (latest, search, hot, story, daily, weekly, monthly)
   ```

4. **Превышение fine-grained скоупа (токен только с `sources:read` вызывает `sources.create`) → ожидается `403 Forbidden`:**
   - Вызов `sources.create` с токеном без `sources:write` возвращает `403` / `isError: true` (`code: "forbidden"`), запись в `sources` не создаётся, попытка фиксируется в `audit_log` (`result = 'rejected'`).

5. **L3-операция (`budgets.update`) и L2 без `dry_run` / `approval_id` → ожидается отказ `403`/`422`:**
   - Вызов `budgets.update` агентом через MCP блокируется с `403 Forbidden` (L3 Human-Only).
   - Вызов L2-инструмента `sources.update(..., dry_run: false)` без валидного `approval_id` отклоняется (`403`/`422`).

### 4.2. Разрешённые операции (должны выполняться успешно + писаться в `audit_log`)

1. **Чтение состояния (`ops.overview`, `ops.runs_list`, `sources.list`):**
   - С валидным `service_token` (скоупы `ops:read`, `sources:read`) возвращает `200 OK` и структурированный JSON без секретов.
2. **Предпросмотр (`sources.preview`):**
   - Выполняет L1 dry-run парсинг с SSRF-проверкой без создания строк в `articles` и `audit_log`.
3. **L1-черновик (`sources.create` с `enabled: false` и `reason: "smoke test"`):**
   - Создаёт **отключённый** черновик источника (`enabled = false`) и записывает строку в `audit_log` с `actor = "mcp:<token-id>"`, `actor_type = "agent"`, `result = "success"`, `reason = "smoke test"`, `before = null`, `after != null`.
4. **L2-цикл (`sources.update`: `dry_run: true` → Approve в `/admin/approvals` → повтор с `approval_id`):**
   - Шаг 1 (`dry_run: true`): агент вызывает `sources.update` для включения созданного черновика (`enabled: true`) — в `admin_approvals` создаётся заявка `pending_human`, возвращается `approval_id` + `diff`.
   - Шаг 2 (Human Approval): оператор в `/admin/approvals` проверяет diff по `approval_id` и нажимает **Approve** — заявка переводится в `approved`.
   - Шаг 3 (Retry with `approval_id`): агент повторяет `sources.update(..., dry_run: false, approval_id)` — сервер проверяет `status === 'approved'`, TTL, `requester_actor === ctx.actor`, `action`, `target_objects`, `params_hash`, атомарно помечает `used_at`, включает источник и фиксирует diff в `audit_log` со ссылкой на `approval_id` (`approval_ref`).
5. **Проверка в Admin UI (`/admin/audit`) и немедленный отзыв токена (`/admin/iam/tokens`):**
   - Открытие `/admin/audit` подтверждает наличие записей `actor = "mcp:<token-id>"` (`actor_type = "agent"`) с полным `before`/`after` diff.
   - Отзыв токена в `/admin/iam/tokens` приводит к немедленному (`≤ 1` сек) отказу `401 Unauthorized` на следующем MCP-запросе без перезапуска сервера.

### 4.3. Очистка стенда после проверки
```bash
docker rm -f aihot-agent-sandbox-pg
unset SESSION_SECRET ADMIN_PASSWORD MCP_SERVICE_TOKEN DATABASE_URL
```
