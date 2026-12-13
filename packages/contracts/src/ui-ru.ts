// Russian interface text, keyed by the English source string (the exact text of t("中文", "English")).
//
// Status: "technically-validated" — AST collection (993 static pairs in RU_ALL), placeholder validation, and
// Lingo.dev CLI engine QA (i18n.json, 983/983 user-facing keys, 0 placeholder mismatches, 0 CJK leaks) have passed.
// Independent human linguistic editorial review has NOT yet been completed; until a human reviewer verifies the
// Russian copy and records sign-off, RU_REVIEW_STATUS remains "technically-validated" (never "owner-approved")
// and the release gate in tests/i18n.test.ts stays a visible TODO.
//
// Scope: RU_UI holds the phase-1 shell/control keys verified by UI_SCOPE (13 files in tests/i18n-check.ts).
// Additional public and admin translations live in ui-ru-extended.ts, ui-ru-bulk.ts, and locales/ru-*.ts
// (merged into RU_ALL in locales/ru-all.ts and verified by tests/i18n-collect.test.ts + Playwright E2E).

export type ReviewStatus = "pending-human-review" | "technically-validated" | "linguistically-reviewed" | "owner-approved";

/** The status of this dictionary as a whole. */
export const RU_REVIEW_STATUS: ReviewStatus = "technically-validated";

export const RU_UI: Readonly<Record<string, string>> = {
  "Appearance": "Оформление",
  "Font": "Шрифт",
  "Site font": "Шрифт сайта",
  "Browser font": "Шрифт браузера",
  "More": "Ещё",
  "Language": "Язык",
  "Edition": "Издание",
  "Tabs": "Разделы",
  "New updates": "Есть обновления",
  "Back": "Назад",
  "Back to top": "Наверх",
  "Main": "Основная навигация",
  "Open source on GitHub": "Открытый код на GitHub",
  "Close": "Закрыть",
  "Previous image": "Предыдущее изображение",
  "Next image": "Следующее изображение",
  "Image": "Изображение",
  "Now reading": "Сейчас читаете",
  "Contents": "Содержание",
  "Admin": "Админка",
  "Dev": "Разработка",
  "Sign out": "Выйти",
  "Content": "Контент",
  "Content Diagnostics": "Диагностика контента",
  "Sources": "Источники",
  "Feedback": "Обратная связь",
  "System": "Система",
  "Runs": "Запуски",
  "Models & Eval": "Модели и оценка",
  "Settings": "Настройки",
  "Audit Log": "Журнал аудита",
};
