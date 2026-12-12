// Product terminology for the interface. Each entry fixes the Russian equivalent of an English source term, the
// context it is used in, and the wordings that must not be used where the term is ambiguous. The owner approves
// and revises these entries; tests/i18n.test.ts checks that the Russian dictionary (ui-ru.ts) follows them.
//
// Status: entries are drafts by the development agent until the owner approves the terminology policy
// (see _bmad-output/ui-locale-architecture.md, "Terminology glossary").

export interface GlossaryEntry {
  /** The English source string, as it appears in t("中文", "English"). */
  english: string;
  /** The approved Russian equivalent (the value in ui-ru.ts). */
  russian: string;
  /** Where the term is used and what it means there. */
  context: string;
  /** Wordings that must not appear in the Russian equivalent, because they are ambiguous here. */
  avoid?: string[];
  /** A critical term: the release check requires it to be approved explicitly. */
  critical: boolean;
}

export const UI_GLOSSARY: readonly GlossaryEntry[] = [
  { english: "More", russian: "Ещё", context: "Menu that opens from the bottom bar; not a quantity.", avoid: ["Больше"], critical: true },
  { english: "Appearance", russian: "Оформление", context: "Menu row for the light and dark theme.", avoid: ["Внешний вид"], critical: true },
  { english: "Font", russian: "Шрифт", context: "Menu row for the typeface setting.", critical: true },
  { english: "Site font", russian: "Шрифт сайта", context: "Option: the site's own typeface.", critical: false },
  { english: "Browser font", russian: "Шрифт браузера", context: "Option: the browser's default typeface.", critical: false },
  { english: "Language", russian: "Язык", context: "Menu row for the interface language (the reader's choice of words).", avoid: ["Локаль", "Lang"], critical: true },
  { english: "Edition", russian: "Издание", context: "Menu row for the English edition's address; shown only on a site that has one.", critical: false },
  { english: "Back", russian: "Назад", context: "Navigation back to the previous page.", avoid: ["Обратно"], critical: true },
  { english: "Back to top", russian: "Наверх", context: "Button that scrolls to the top of an article or page.", critical: true },
  { english: "Close", russian: "Закрыть", context: "Button that closes a sheet, dialog or image viewer.", avoid: ["Выход"], critical: true },
  { english: "Previous image", russian: "Предыдущее изображение", context: "Image viewer: previous picture.", critical: false },
  { english: "Next image", russian: "Следующее изображение", context: "Image viewer: next picture.", critical: false },
  { english: "Image", russian: "Изображение", context: "Image viewer label.", avoid: ["Картинка"], critical: false },
  { english: "Contents", russian: "Содержание", context: "Outline of an article's headings.", avoid: ["Оглавление"], critical: false },
  { english: "Now reading", russian: "Сейчас читаете", context: "Outline marker for the heading the reader is at.", critical: false },
  { english: "Main", russian: "Основная навигация", context: "Accessible name of the main site navigation.", critical: false },
  { english: "Tabs", russian: "Разделы", context: "Accessible name of the bottom navigation bar.", avoid: ["Вкладки"], critical: false },
  { english: "New updates", russian: "Есть обновления", context: "Marker on a tab that has new content.", critical: false },
  { english: "Open source on GitHub", russian: "Открытый код на GitHub", context: "Link to the project's source code.", critical: false },
];
