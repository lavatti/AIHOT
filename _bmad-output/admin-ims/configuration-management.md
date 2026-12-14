# Управление конфигурациями, таксономией и правилами (Configuration Registry)

- **Роль:** Winston (System Architect)
- **Этап внедрения:** **Stage 2 — Phase 2C (DB Config & Taxonomy)**; наполнение данными LabourLens выполняется на **Stage 4 (LabourLens Domain Setup)** без правок ядра.
- **Принцип дизайна:** Универсальный, полностью независимый от конкретной отрасли (industry-agnostic) реестр конфигураций. Никакие отраслевые данные (включая LabourLens-топики или источники) не захардкожены в ядре реестра — они загружаются как декларативные пакеты данных. Доступен через Admin UI, Admin REST API и Admin MCP поверх `AdminService`.

---

## 1. Назначение и области применения

Реестр заменяет статические файлы (`industry/taxonomy.ts`, `industry/topics.json`, `industry/selection.ts`, `site/site.ts`) на версионируемое хранилище в PostgreSQL с фоллбэком на дефолты из кода при первом старте.

Поддерживаемые пространства имён (`namespace`):
1. `taxonomy` — категории, темы (`topics`), теги, синонимы, иерархии сущностей, правила локализации ярлыков (`zh`/`en`/`ru`).
2. `selection` — пороги отбора (`browseFloor`, `editorialMinScore`, веса факторов, правила `admission`).
3. `prompts_policy` — версии промптов, параметры `editorial` политики (без секретов).
4. `industry_pack` — метаданные отрасли (название, локали по умолчанию, активные `categories`).
5. `module:<name>` — конфигурация конкретного модуля (валидируемая его собственной Zod-схемой).

---

## 2. Модель данных (Versioning & Scoping)

```sql
config_sets (
  id              bigserial PRIMARY KEY,
  namespace       text NOT NULL,          -- 'taxonomy' | 'selection' | 'module:<name>' ...
  scope           text NOT NULL,          -- 'global' | 'industry' | 'organization'
  scope_id        text NOT NULL,          -- 'global' | '<industry_slug>' | '<org_id>'
  active_version  integer NOT NULL DEFAULT 1,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (namespace, scope, scope_id)
)

config_versions (
  id              bigserial PRIMARY KEY,
  config_set_id   bigint NOT NULL REFERENCES config_sets(id),
  version         integer NOT NULL,
  schema_version  integer NOT NULL,       -- версия контракта схемы
  data            jsonb NOT NULL,         -- полезная нагрузка конфига
  checksum        text NOT NULL,          -- SHA-256 от канонического JSON
  status          text NOT NULL,          -- 'draft' | 'active' | 'superseded' | 'rolled_back'
  reason          text NOT NULL,
  created_by      text NOT NULL,          -- actor
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (config_set_id, version)
)
```

---

## 3. Жизненный цикл: Validate → Diff → Apply → Rollback

1. **Validate (`config.validate` / `POST .../validate`):**
   - Проверяет `data` по строгой Zod-схеме для данного `namespace` и `schema_version`.
   - Проверяет **ссылочную целостность**:
     - В `taxonomy`: нет дублирующихся slug, все `parent_slug` существуют, нет циклов в иерархии, все синонимы ссылаются на валидные канонические теги/сущности.
     - В `selection`: пороги находятся в допустимых границах (`0..100`), `browseFloor <= editorialMinScore`.
   - Проверяет **влияние на существующие данные (Impact Check)**: сколько активных источников или опубликованных статей используют удаляемую категорию/тег.
2. **Diff (`config.diff` / `POST .../diff`):**
   - Вычисляет структурный JSON Patch (`add`, `remove`, `replace`) между `active_version` и переданным черновиком (или между двумя сохранёнными версиями `fromVersion` -> `toVersion`).
   - Формирует `warnings[]` (например, при удалении активной категории или сдвиге порога > ±15 пунктов).
3. **Apply (`config.apply` / `PUT .../configs/:namespace`, уровень L2):**
   - Требует `expectedVersion` (защита от перезаписи конкурентных правок -> `409 Conflict`), предварительного `dry_run: true` (возвращает `approval_id`) и отдельного одобрения человека в `/admin/approvals` перед повторным вызовом с `approval_id`.
   - В транзакции создаёт новую запись `config_versions` со статусом `'active'`, переводит предыдущую активную в `'superseded'`, обновляет `config_sets.active_version`, пишет в `audit_log` (fail-closed) и отправляет уведомление об инвалидации локального кэша (`notifyPublicCache` / in-process pubsub).
   - **Инвариант:** Удаление категории/темы, на которые ссылаются активные `sources` или `publications`, без явного `migrationMap` заблокировано для AI-агентов (уровень **L3 — Human-Only**).
4. **Rollback (`config.rollback` / `POST .../rollback`, уровень L2):**
   - Не удаляет историю! Создаёт **новую** версию `N+1` с точным содержимым целевой версии `K`, помечая действие как `config.rollback` в `audit_log`. Для AI-агента требует `dry_run` + одобрение человека. Это сохраняет линейную историю и аудируемость.

---

## 4. Import / Export (Переносимость между окружениями)

- **Export (`GET /api/admin/configs/export?scope=industry&scopeId=...`):**
  - Выгружает детерминированный JSON-манифест (без секретов, с `schemaVersion`, `checksum`, `exportedAt`) для переноса конфигурации отрасли между `staging` и `production` или создания шаблона новой вертикали.
- **Import (`POST /api/admin/configs/import`):**
  - Работает в два шага: сначала обязательный `dry_run: true` (валидация всех namespaces + полный diff + заявка `pending_human` в `admin_approvals` с `approval_id`), затем повторный вызов с `approval_id`, одобренным человеком (уровень L2; при удалении активных категорий — L3 Human-Only).
  - Поддерживает режим `bootstrap_if_empty` (используется при развёртывании новой отрасли с нуля).
