// The interface's language. The reader chooses it in 更多; it is separate from the page's language (the address,
// Locale in ./i18n.ts) and from the language of generated text. Only interface words follow it: article text,
// feeds, sitemaps and every other content output keep their own language.
import type { Phrase, Translate } from "./i18n.ts";
import { RU_UI } from "./ui-ru.ts";
import { RU_UI_EXTENDED } from "./ui-ru-extended.ts";
import { RU_UI_BULK } from "./ui-ru-bulk.ts";

export const UI_LOCALES = ["en", "ru", "zh"] as const;
export type UiLocale = (typeof UI_LOCALES)[number];

/** The English interface is the safe default: server HTML is always English, whatever the reader chose. */
export const DEFAULT_UI_LOCALE: UiLocale = "en";

/** The browser storage key for the reader's interface language (read through apps/web/app/lib/browser-storage.ts). */
export const UI_LOCALE_KEY = "aihot-ui-locale";

/** A stored or passed value as a supported interface language; anything else is the default. */
export function parseUiLocale(value: unknown): UiLocale {
  return (UI_LOCALES as readonly unknown[]).includes(value) ? (value as UiLocale) : DEFAULT_UI_LOCALE;
}

const russian = (english: unknown): unknown => {
  if (typeof english !== "string") return english;
  if (Object.hasOwn(RU_UI, english)) return RU_UI[english];
  if (Object.hasOwn(RU_UI_EXTENDED, english)) return RU_UI_EXTENDED[english];
  if (Object.hasOwn(RU_UI_BULK, english)) return RU_UI_BULK[english];
  return english;
};

/**
 * t(…) for the interface. Two arguments: t("中文", "English") returns the Chinese, the English, or the Russian,
 * which is looked up by the English string (exact match) and falls back to English when no translation exists.
 * A Phrase or a plain Chinese string keeps the meaning it has in ./i18n.ts.
 */
export function uiTranslator(ui: UiLocale): Translate {
  return ((a: unknown, b?: unknown) => {
    if (b === undefined) {
      if (typeof a === "string") return a;
      const phrase = a as Phrase;
      return ui === "zh" ? phrase.zh : ui === "ru" ? russian(phrase.en) : phrase.en;
    }
    return ui === "zh" ? a : ui === "ru" ? russian(b) : b;
  }) as Translate;
}

const ruPluralRules = new Intl.PluralRules("ru");

/** Selects Russian plural form (1 статья / 2 статьи / 5 статей) via standard Intl.PluralRules. */
export function pluralRu(n: number, one: string, few: string, many: string): string {
  const cat = ruPluralRules.select(n);
  if (cat === "one") return one;
  if (cat === "few") return few;
  return many;
}
