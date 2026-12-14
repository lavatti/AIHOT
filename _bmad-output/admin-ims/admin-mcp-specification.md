# Спецификация Admin & IMS MCP (`POST /api/admin/mcp`)

- **Роль:** Winston (System Architect)
- **Связанные документы:** [admin-ims-mcp-proposal.md](../admin-ims-mcp-proposal.md), [target-architecture.md](./target-architecture.md)
- **Референс существующего MCP:** `apps/api/src/routes/mcp.ts`

---

## 1. Сравнение вариантов транспорта и рекомендация

| Критерий | Вариант A: Remote Streamable HTTP (`/api/admin/mcp`) | Вариант B: Local `stdio` MCP Server | Вариант C: Hybrid (Remote HTTP + тонкий local `stdio` bridge) |
|---|---|---|---|
| **Доступ из контейнеров/CI/внешних агентов** | Нативно работает по HTTPS через reverse proxy / LAN | Невозможен без SSH/docker exec | Работает везде |
| **Аутентификация и аудит** | Единый Bearer-токен, IP, `request_id`, rate-limit на уровне Fastify | Опора на локальные права ОС, сложнее привязка к сервисным аккаунтам | Единая модель Bearer-токена на сервере |
| **Синхронизация с БД/очередями** | Работает в том же процессе `apps/api`, видит `pg-boss` и кэш | Требует прямого `DATABASE_URL` на машине оператора (риск утечки БД-кредов) | Локальный агент не имеет `DATABASE_URL` |
| **Совместимость с локальными IDE (Cursor, Claude Code, Antigravity)** | Нативная поддержка Streamable HTTP в современных клиентах; для старых клиентов нужен bridge | Нативная для всех IDE | Полная совместимость через `mcp-remote` / тонкий proxy |
| **Изоляция от секретов `.env`** | Агент никогда не видит `.env` или `DATABASE_URL` | Процесс запускается с env, риск чтения секретов | Безопасно |

**Рекомендация (ADR-002):** Принять **Вариант C — Гибридную архитектуру транспорта**: канонический серверный **Remote Streamable HTTP на `POST /api/admin/mcp`** в `apps/api` + опциональный тонкий **локальный `stdio` bridge** (например, `mcp-remote` или локальный HTTP-прокси) для локальных IDE.
- Локальный `stdio` bridge **никогда не имеет прямого доступа к PostgreSQL (`DATABASE_URL`) или `.env`** и **никогда не обходит `AdminService`** — он лишь проксирует JSON-RPC и `Authorization: Bearer <token>` по TLS к `POST /api/admin/mcp`.

---

## 2. Строгая изоляция от публичного `POST /api/mcp`

| Параметр | Публичный MCP (`POST /api/mcp`) | Admin & IMS MCP (`POST /api/admin/mcp`) |
|---|---|---|
| **Назначение** | Чтение новостей, событий, дайджестов | Управление платформой, источниками, конфигами, модулями, IMS |
| **Аутентификация** | Анонимный (`no auth`) | **Обязательный** `Authorization: Bearer <token>` (`401` при отсутствии); отдельный от публичного MCP и от cookie `aihot_admin` |
| **TLS и сетевая политика** | Публичный интернет (`CORS`/host policy) | **Обязательный TLS (HTTPS)** на reverse proxy; **VPN / приватная сеть / IP allowlist (`allowed_cidrs`)**. **Запрещено выставлять в публичный интернет без дополнительной сетевой изоляции** |
| **Инстанс `McpServer`** | Отдельный `buildMcpServer()` в `routes/mcp.ts` | Отдельный `buildAdminMcpServer()` в `routes/admin-mcp.ts` |
| **Доступные инструменты** | Только публичные read-only (`readOnlyHint: true`) | Динамический список по `scopes` токена (Read / Write / Dangerous) |
| **Кэширование ответов** | Кэш `answers` 30–300 сек | **Запрещено** (`Cache-Control: no-store`, всегда свежие данные из БД) |
| **Внешние данные в ответах** | Помечены `untrusted_external_data` | То же + **строгая редакция секретов** (`SecretRedactor`) перед отдачей |

**Инвариант безопасности:** Ни один инструмент из `admin-mcp.ts` никогда не регистрируется в `mcp.ts`. Отдельный Fastify-плагин `registerAdminMcp(app)` монтируется только если включён флаг `ADMIN_MCP_ENABLED=true`.

---

## 3. Контракт транспорта и протокола

1. **Эндпоинт:** `POST /api/admin/mcp` (плюс `GET /api/admin/mcp` и `DELETE /api/admin/mcp` только если требуется session-режим SDK; предпочтителен **stateless Streamable HTTP** на запрос, аналогично `apps/api/src/routes/mcp.ts`, чтобы избежать висящих SSE-сессий при рестартах).
2. **Ограничения тела запроса:** `MAX_REQUEST_BODY_SIZE = 512 * 1024` (512 KB — больше, чем у публичного MCP, для импорта конфигов/таксономии, но с жёсткой защитой от DoS).
3. **Заголовки:**
   - `Authorization: Bearer aihot_adm_<prefix>.<secret>` (обязателен).
   - `X-Request-Id` (опционален, если не передан — генерируется UUIDv7 и возвращается в ответе).
   - `Idempotency-Key` (рекомендуется для Write/Dangerous tools, также поддерживается как поле `idempotency_key` в payload аргументов инструмента, так как не все MCP-клиенты прокидывают кастомные HTTP-заголовки на `tools/call`).
4. **Динамическая фильтрация `tools/list`:**
   - При инициализации `buildAdminMcpServer(principal)` регистрируются **только те инструменты**, на которые у `principal.scopes` есть права и которые разрешены для `principal.actorType` по матрице автономности (инструменты классов **L3 Human-Only** и **L0 Forbidden** скрыты от агентов).
   - Для каждого инструмента корректно выставляются MCP `annotations`: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`.

---

## 4. Обработка ошибок, идемпотентность и Rate Limiting

### 4.1. Маппинг ошибок
Ошибки транспортного уровня (до JSON-RPC) возвращают стандартный HTTP Problem Details (`application/problem+json`):
- `401 Unauthorized` — отсутствует, просрочен, отозван или невалиден Bearer-токен.
- `403 Forbidden` — IP вне allowlist или сервер MCP отключён.
- `429 Too Many Requests` — превышен rate limit токена/IP (с заголовком `Retry-After`).

Ошибки уровня инструмента (`tools/call`) возвращают валидный MCP-ответ с `isError: true` и структурированным `structuredContent.error` **без стектрейсов и внутренних деталей БД**:
- `forbidden` (`403`) — не хватает scope (например, `budgets:write`) или нарушение `tenantScope`.
- `invalid_request` (`400` / `422`) — ошибка Zod-валидации или бизнес-ограничения (например, попытка задать `interval_minutes < 1`).
- `not_found` (`404`) — сущность не найдена или недоступна в данном `tenantScope`.
- `conflict` (`409`) — оптимистичная блокировка (`Conflict`) или несовпадение параметров при повторном `idempotency_key`.
- `confirmation_required` (`428`) — операция уровня L2 требует предварительного вызова с `dry_run: true` (возвращает `approval_id` и `diff`), одобрения человеком в `/admin/approvals` (`approvals:decide`) и повторного вызова агентом с `approval_id`.
- `rate_limited` (`429`) — превышен лимит вызовов конкретного класса инструментов.
- `internal_error` (`500`) — неожиданная ошибка; детали пишутся только в серверный лог с `request_id`.

### 4.2. Идемпотентность
- Все Write/Dangerous инструменты принимают опциональный `idempotency_key: string (uuid/ulid, max 128)`.
- Ключ хранится в таблице `admin_idempotency_keys (actor_id, tool_name, key, args_hash, response_json, expires_at)` с TTL **24 часа**.
- Повторный вызов с тем же ключом и тем же `args_hash` возвращает кэшированный результат без повторного выполнения мутации.
- Повторный вызов с тем же ключом, но **другим** `args_hash` возвращает `conflict`.

### 4.3. Rate Limiting и лимиты батчей
| Класс инструментов | Лимит на токен | Лимит на IP | Ограничение батча |
|---|---|---|---|
| **Read** | 120 req/min | 240 req/min | `limit <= 100` элементов на страницу |
| **Write** | 30 req/min | 60 req/min | Макс. 20 сущностей за один batch-вызов |
| **Dangerous / Heavy** | 5 req/min | 10 req/min | Макс. 10 сущностей или 1 конфиг-снимок |

Отдельный жёсткий лимит на неуспешные попытки аутентификации: `10` ошибок `401` с одного IP за 15 минут -> временная блокировка IP на 15 минут (аналогично `tooManyAttempts` в `admin-auth.ts`).
