# Scope and Boundaries: Этапы Stage 1–4 и границы Stage 1

- **Инициатива:** LabourLens / AIHOT — Administrative Management Platform
- **Текущий этап:** **Stage 1 (Discovery, Governance & Owner Decisions — `OD-01..OD-08`: Pending Owner Approval (Reviewed by BMAD))**
- **Базовое состояние кода:** `lavatti/AIHOT`, ветка `test-server` @ `f9dbade`
- **Связанные документы:** [product-brief.md](./product-brief.md), [owner-decisions.md](./owner-decisions.md), [implementation-roadmap.md](./implementation-roadmap.md), [industry-target-architecture.md](../industry-target-architecture.md)

---

## 1. Жёсткое правило Stage 1 (Zero Code & Zero LabourLens Data)

**Stage 1 является исключительно аналитико-управленческим и архитектурно-подготовительным этапом.**

В рамках Stage 1:
- **НЕ** вносятся изменения в исходный код (`packages/`, `apps/`, `modules/`, `database/migrations/`, `site/`, `industry/`).
- **НЕ** выполняется наполнение данными конкретно для **LabourLens** (источники в `industry/sources.json`, таксономия рынка труда в `industry/taxonomy.ts` / `industry/topics.json`, сиды, переводы отраслевых сущностей).
- Итогом Stage 1 является согласованный пакет проектных документов и **подготовленные к финальному утверждению владельцем решения (`OD-01..OD-08`, Pending Owner Approval (Reviewed by BMAD))**, разблокирующие реализацию **Stage 2** после sign-off.

> **Важное уточнение по связи с `industry-target-architecture.md`:**
> Описанная в [industry-target-architecture.md](../industry-target-architecture.md) **Phase 0 (LabourLens Core Readiness — замена AI-сущностей и источников на данные рынка труда)** относится к **Stage 4 (LabourLens Domain Setup)** и **явно запрещена к смешиванию со Stage 1–3** данного трека универсальной платформы.

---

## 2. Детализация Stage 1: In-Scope vs Out-of-Scope

### Входит в рамки Stage 1 (In-Scope)
1. Фиксация бизнес-цели, ценности, стратегического обоснования универсальности и операционных рисков ([product-brief.md](./product-brief.md)).
2. Чёткое унифицированное определение границ между Stage 1, Stage 2 (фазы 2A–2D), Stage 3 и Stage 4 ([scope-and-boundaries.md](./scope-and-boundaries.md)).
3. Определение матрицы ролей, ответственности и разделения обязанностей (Separation of Duties: `Human` vs `AI-Agent`) ([stakeholders-and-roles.md](./stakeholders-and-roles.md)).
4. Отделение подтверждённых фактов о коде `f9dbade` от явных допущений и открытых вопросов ([open-questions-and-assumptions.md](./open-questions-and-assumptions.md)).
5. Подготовка и ревью пакета решений владельца **OD-01..OD-08** (`Pending Owner Approval (Reviewed by BMAD)`) и точного состава Stage 2 ([owner-decisions.md](./owner-decisions.md)).

### Исключено из рамок Stage 1 (Out-of-Scope)
1. **Любая разработка и правки кода** (включая MCP-сервер, миграции БД, эндпоинты Fastify, UI-компоненты).
2. **Наполнение отраслевыми данными LabourLens:** добавление или редактирование источников рынка труда, категорий, тем, тегов, синонимов, сущностей или промптов под LabourLens.
3. **Развёртывание в Portainer, изменение `.env`, ротация секретов и любые операции с live-БД.**
4. **Изменение публичного `POST /api/mcp`** (он остаётся анонимным и read-only на всех этапах).

---

## 3. Унифицированная дорожная карта этапов: Stage 1 → Stage 2 → Stage 3 → Stage 4

Ниже зафиксировано единое для всех документов разделение ответственности между четырьмя этапами. **Реализация DB-таксономии (Фаза 2C) и управления модулями (Фаза 2D) строго относится к Stage 2 и НЕ смешивается со Stage 3 (Full Testing & Proof of Readiness).**

| Этап | Название и фокус | Что входит (Deliverables) | Что НЕ входит (Boundaries) | Критерий выхода (Exit Criteria) |
|---|---|---|---|---|
| **Stage 1** *(на ревью)* | **Discovery, Governance & Owner Decisions** | Пакет аналитических и архитектурных документов (`admin-ims/*`), рекомендации по `OD-01..OD-08` (**Pending Owner Approval (Reviewed by BMAD)**). | Любой код, миграции БД, данные LabourLens, настройка инфраструктуры. | Все решения `OD-01..OD-08` получили финальный sign-off Владельца платформы. |
| **Stage 2** | **Functional Implementation (Фазы 2A–2D)** | **Фаза 2A (Admin MSP MVP):** гибрид `POST /api/admin/mcp` + опциональный stdio-bridge (без прямого доступа к БД), `service_tokens`, аддитивный `Principal` (`Human` vs `AI-Agent` + fine-grained скоупы + `ADMIN_PASSWORD`), жёсткая политика `L1/L2/L3/L0` (`prepare -> human approval -> confirm`), fail-closed append-only `audit_log`, **обязательный минимум Admin UI** (System Overview, Service Tokens & Revocation, Audit Viewer, Approvals Queue, Settings, Runs/Recovery + Sources, Models/Budgets, Content, Notifications/Feedback, Read-Only Config).<br>**Фаза 2B:** Multi-User RBAC и изоляция тенантов.<br>**Фаза 2C:** Версионируемая DB-таксономия и конфиг отрасли (OD-05).<br>**Фаза 2D:** Управление модулями с runtime feature-flags и preflight (OD-06) + модули `modules/ims-*`. | Наполнение данными конкретной отрасли LabourLens; изменение публичного `POST /api/mcp`. | Реализован и собран универсальный функционал Stage 2 (начиная с Фазы 2A MVP) без отраслевого хардкода. |
| **Stage 3** | **Full Testing & AI-Agent Proof of Readiness** | Полный локальный quality gate (`typecheck`, `test:i18n`, `test:standalone`, `architecture.test.ts`, `@aihot/web` + Playwright E2E, RAM-Postgres backend-тесты); **8 обязательных негативных тестов безопасности**; настройка среды ИИ-агента (токены, скоупы, клиент); сквозной smoke-прогон `prepare -> human approval -> confirm` и проверка fail-closed `audit_log`. | Разработка новой функциональности (DB-таксономия и модули уже в Stage 2), правки данных LabourLens. | Все тесты и 8 негативных security-тестов зелёные локально; готовность ИИ-агента доказана на staging/тестовом стенде; обновлён memlog. |
| **Stage 4** | **LabourLens Domain Setup** | Чисто отраслевое развёртывание **LabourLens**: удаление legacy AI-сущностей, настройка источников рынка труда, загрузка таксономии, справочников профессий/навыков и организаций, запуск живого сбора и дайджестов на `test-server`. | Изменение архитектуры ядра, политик безопасности или обход `audit_log`. | LabourLens работает на `test-server` поверх доказанной платформы Stage 2–3. |

---

## 4. Соответствие этапов Administrative Platform (Stage 1–4) и IMS Phases (Phase 0–3)

Чтобы исключить расхождения с [industry-target-architecture.md](../industry-target-architecture.md):
- **Phase 0 (`LabourLens Core Readiness`)** — это **Stage 4 (`LabourLens Domain Setup`)**. Она не смешивается со Stage 1–3 и выполняется поверх готовой и верифицированной платформы.
- **Phase 1 (`Identity, RBAC & Multi-Org`)**, **Phase 2 (`Skills Demand & Intelligence`)** и **Phase 3 (`Programs, Initiatives & Gap Matching`)** соответствуют функциональным фазам **Stage 2 (Фазы 2B, 2C, 2D)**, опирающимся на фундамент **Фазы 2A (Admin MSP MVP)**.
- **Stage 3** выделен исключительно под **полное тестирование и доказательство готовности (Proof of Readiness)** перед доменным запуском LabourLens в **Stage 4**.
