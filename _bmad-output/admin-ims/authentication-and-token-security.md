# Аутентификация и безопасность токенов (Bearer Tokens & Service Accounts)

- **Роль:** Winston (System Architect)
- **Референсы в коде:** `packages/backend/src/admin/auth.ts`, `packages/backend/src/lib/ids.ts` (`sha256`), `apps/api/src/routes/admin-auth.ts`

---

## 1. Модель субъектов (`service_tokens` в Phase 2A, `users`/`tenants`/`tenant_memberships` в Phase 2B)

Для AI-агентов, CI/CD-скриптов и интеграционных мостов в Phase 2A вводится **единая** таблица `service_tokens` (без отдельной таблицы `service_accounts` и без отдельной таблицы `admin_api_tokens`). В Phase 2B для интерактивных пользователей и мультитенантности добавляются `users`, `tenants` и `tenant_memberships`:

```sql
-- Концептуальная схема Phase 2A
service_tokens (
  id              bigserial PRIMARY KEY,
  actor_label     text NOT NULL,               -- напр. "labourlens-ops-agent"
  actor_type      text NOT NULL DEFAULT 'agent', -- 'agent' | 'service'
  role            text NOT NULL,               -- напр. "mcp_config_agent"
  scopes          text[] NOT NULL,             -- явный список разрешённых scopes
  tenant_scope    jsonb NOT NULL DEFAULT '{}', -- {"industryId": "labour-market"}
  token_prefix    text UNIQUE NOT NULL,        -- открытый префикс для O(1) lookup
  token_hash      text NOT NULL,               -- HMAC-SHA256 / SHA-256 (64 hex chars)
  allowed_cidrs   text[] NULL,                 -- опциональный IP allowlist
  expires_at      timestamptz NOT NULL,        -- обязательный TTL
  revoked_at      timestamptz NULL,
  revoked_by      text NULL,
  revoke_reason   text NULL,
  last_used_at    timestamptz NULL,
  last_used_ip    inet NULL,
  created_by      text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
)
```

---

## 2. Формат и криптографическое хранение Bearer-токенов

### 2.1. Формат токена
Каждый токен состоит из **открытого префикса (идентификатора)** и **криптографического секрета**:

```text
aihot_adm_<prefix_12chars>.<secret_43chars_base64url>
```
- `aihot_adm_` — фиксированный префикс типа токена (позволяет секрет-сканерам и `SecretRedactor` мгновенно распознавать утечку в логах/тексте).
- `<prefix_12chars>` — 9 случайных байт в base64url (или hex), хранится в БД **в открытом виде** (`token_prefix`) и служит ключом быстрого индексного поиска `O(1)` без перебора всех строк.
- `<secret_43chars_base64url>` — 32 байта из `crypto.randomBytes(32).toString("base64url")` (256 бит энтропии).

### 2.2. Хранение в БД (Hash-at-Rest)
Полный токен **никогда** не сохраняется в БД. В таблице `service_tokens` хранятся только:
- `token_prefix` (уникальный индекс)
- `token_hash` — `SHA-256` (или `HMAC-SHA256` с `SESSION_SECRET` / перцем) от **полной** строки токена в hex (64 символа).
- `actor_label`, `role`, `scopes text[]`, `tenant_scope` — атрибуты субъекта и пересечение прав.
- `expires_at timestamptz NOT NULL` — обязательный TTL.
- `revoked_at timestamptz NULL`, `revoked_by text NULL`, `revoke_reason text NULL`.
- `last_used_at timestamptz NULL`, `last_used_ip inet NULL`.
- `allowed_cidrs text[] NULL` — опциональный список разрешённых IP/подсетей.

### 2.3. Проверка токена (Constant-Time)
Алгоритм верификации в `PrincipalResolver`:
1. Извлечь заголовок `Authorization: Bearer <token>`. Проверить формат `^aihot_adm_([A-Za-z0-9_-]{8,16})\.([A-Za-z0-9_-]{32,64})$`.
2. Найти запись в `service_tokens` по `token_prefix`.
3. Вычислить `expectedHash = hmacSha256(pepper, token)` и сравнить с `row.token_hash` строго через `crypto.timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(row.token_hash, 'hex'))`.
4. Проверить инварианты:
   - `row.revoked_at IS NULL`
   - `row.expires_at > now()`
   - `clientIp` входит в `allowed_cidrs` (если заданы).
5. При любой ошибке — вернуть `401 Unauthorized` с унифицированным сообщением `"Invalid or expired admin token"` (не раскрывая, не найден ли префикс, истёк ли TTL или отозван ли токен) и инкрементировать счётчик brute-force по IP.

---

## 3. Жизненный цикл: TTL, ротация и отзыв

1. **Обязательный TTL:** Бессрочные токены запрещены.
   - Для AI-агентов: рекомендуемый TTL **30 дней**, максимальный **90 дней**.
   - Для временных операционных задач: **1–24 часа**.
2. **Бесшовная ротация (`rotate`):**
   - При ротации создаётся **новый** токен с тем же `actor_label`, `role`, `scopes` и `tenant_scope`, а старому токену устанавливается `expires_at = min(expires_at, now() + interval '24 hours')` (grace period до 24 часов, либо мгновенный отзыв `graceHours = 0`).
   - Секрет нового токена показывается ровно **один раз** в ответе на `create`/`rotate`.
3. **Мгновенный отзыв (`revoke`) без рестарта приложения:**
   - Установка `revoked_at = now()` в `service_tokens` блокирует все последующие запросы **немедленно и без перезапуска `apps/api`** — `PrincipalResolver` выполняет быстрый индексный lookup по `token_prefix` напрямую в PostgreSQL (либо при использовании in-memory кэша выполняется синхронная инвалидация в рамках транзакции/pubsub без окна устаревания).
4. **Аварийный "Kill Switch":**
   - Переменная/флаг `ADMIN_MCP_ENABLED=false` (или массовый отзыв токенов `revoked_at = now()` в `service_tokens`) мгновенно отключает всех или конкретного AI-агента без удаления истории аудита.
5. **Безопасный Bootstrap первого токена:**
   - Первый сервисный токен создаётся **только** одним из двух доверенных способов:
     1. Через веб-админку (`/admin/iam`), защищённую `ADMIN_PASSWORD` + cookie-сессией `aihot_admin` + `x-csrf-token` (`super_admin`, `actor_type = 'human'`);
     2. Через локальную серверную CLI-утилиту (`npm run admin:token:create -- --label ... --role mcp_config_agent`) оператором с прямым доступом к серверу.
   - Создание токенов **никогда** не выполняется через публичный или неаутентифицированный эндпоинт и **запрещено** для AI-агентов (L0).

---

## 4. Защита от утечек и редакция секретов (`SecretRedactor`)

1. **Запрет выдачи секретов через API и MCP:**
   - Ни один эндпоинт `/api/admin/*` и ни один инструмент `/api/admin/mcp` не возвращает значения переменных из `process.env` (`ADMIN_PASSWORD`, `SESSION_SECRET`, `DATABASE_URL`, ключи LLM, вебхуки с токенами).
   - Для `notify_targets` возвращается только `config_ref` (имя ссылки) и маскированный превью-идентификатор, но не URL вебхука целиком.
2. **Автоматическая редакция (`SecretRedactor`):**
   - Все исходящие логи Fastify, записи `audit_log` (`before`/`after`/`reason`) и ответы MCP проходят через фильтр регулярных выражений, заменяющий:
     - `aihot_adm_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+` -> `aihot_adm_[REDACTED]`
     - `Bearer\s+[A-Za-z0-9._-]+` -> `Bearer [REDACTED]`
     - `postgres(ql)?://[^\s"']+` -> `postgres://[REDACTED]`
     - `sk-[A-Za-z0-9]{20,}` -> `sk-[REDACTED]`
   - Поля с ключами `password`, `secret`, `token`, `apiKey`, `webhookUrl`, `authorization` в JSON-диффах принудительно маскируются как `"[REDACTED]"`.
