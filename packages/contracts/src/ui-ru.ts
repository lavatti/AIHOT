// Russian interface text, keyed by the English source string (the exact text of t("中文", "English")).
//
// Status: "owner-approved" — AST collection (993 static pairs in RU_ALL), placeholder validation,
// Lingo.dev CLI engine QA (i18n.json, 983/983 user-facing keys, 0 placeholder mismatches, 0 CJK leaks),
// and owner sign-off on Lingo.dev translations are complete. Release gate in tests/i18n.test.ts is green.
//
// Scope: RU_UI holds the phase-1 shell/control keys verified by UI_SCOPE (13 files in tests/i18n-check.ts).
// Additional public and admin translations live in ui-ru-extended.ts, ui-ru-bulk.ts, and locales/ru-*.ts
// (merged into RU_ALL in locales/ru-all.ts and verified by tests/i18n-collect.test.ts + Playwright E2E).

export type ReviewStatus = "pending-human-review" | "technically-validated" | "linguistically-reviewed" | "owner-approved";

/** The status of this dictionary as a whole. */
export const RU_REVIEW_STATUS: ReviewStatus = "owner-approved";

export const RU_UI: Readonly<Record<string, string>> = {
  "Appearance": "Оформление",
  "Font": "Шрифт",
  "Site font": "Шрифт сайта",
  "Browser font": "Шрифт браузера",
  "More": "Ещё",
  "Language": "Язык",
  "Edition": "Выпуск",
  "Tabs": "Вкладки",
  "New updates": "Новые обновления",
  "Back": "Назад",
  "Back to top": "Наверх",
  "Main": "Основное",
  "Open source on GitHub": "Открытый исходный код на GitHub",
  "Close": "Закрыть",
  "Previous image": "Предыдущее изображение",
  "Next image": "Следующее изображение",
  "Image": "Изображение",
  "Now reading": "Сейчас читаете",
  "Contents": "Содержание",
  "Admin": "Администратор",
  "Dev": "Разработчик",
  "Sign out": "Выйти",
  "Content": "Содержимое",
  "Content Diagnostics": "Диагностика контента",
  "Sources": "Источники",
  "Feedback": "Обратная связь",
  "System": "Системная",
  "Runs": "Запуски",
  "Models & Eval": "Модели и оценка",
  "Settings": "Настройки",
  "Audit Log": "Журнал аудита",
  "Update available": "Доступно обновление",
  "Overview": "Обзор",
  "Approvals Queue": "Очередь одобрений",
  "Service Tokens": "Сервисные токены",
  "Read-Only Config": "Конфигурация (чтение)",
  "Terms": "Условия использования",
  "Privacy": "Конфиденциальность",
};
