// Russian interface text, keyed by the English source string (the exact text of t("中文", "English")).
//
// Status: every entry is a technical draft prepared by the development agent. It is NOT linguistically reviewed.
// Until an independent qualified Russian reviewer has checked it and the review is recorded in GitHub, the status
// stays "pending-human-review" and the release gate (tests/i18n.test.ts, RELEASE_STATUS) keeps the Russian interface
// out of release-ready state. See _bmad-output/ui-locale-architecture.md, section "Human translation review".
//
// Scope (phase 1): the public shell and its shared controls, listed in tests/i18n.test.ts (UI_SCOPE). Strings on
// other screens remain in English under the Russian interface until they are migrated and reviewed.

export type ReviewStatus = "pending-human-review" | "technically-validated" | "linguistically-reviewed" | "owner-approved";

/** The status of this dictionary as a whole. */
export const RU_REVIEW_STATUS: ReviewStatus = "pending-human-review";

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
