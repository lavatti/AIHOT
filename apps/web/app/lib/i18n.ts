// The reader's language on the web. The address decides it: /en and every page under /en/ are English, the rest
// Chinese, so the CDN (which keeps one copy per address) never serves one language to a reader of the other, and a
// shared link opens in the language it was shared in. No cookie, no Accept-Language, no redirect by browser language.
// The words themselves (t, L, zh, Phrase, Text) are the engine's, in @aihot/contracts/i18n.
import { useLocation } from "react-router";
import { hasEnglish } from "@aihot/contracts/reader-pages";
export { hasEnglish, localizePath } from "@aihot/contracts/reader-pages";
export { readingApi as apiIn } from "@aihot/contracts/english";
import { ENGLISH } from "@aihot/contracts/english";
import { inLanguage, localeOf, pagePath, translator, type Locale, type Translate } from "@aihot/contracts/i18n";
import { uiTranslator, type UiLocale } from "@aihot/contracts/ui-locale";
import { currentUiLocale, useUiLocale } from "./ui-locale.ts";

export { isPhrase, L, localeOf, pagePath, shownIn, translator, zh } from "@aihot/contracts/i18n";
export type { Locale, Phrase, Text, Translate } from "@aihot/contracts/i18n";
export { uiTranslator, useUiLocale };
export type { UiLocale };

export function useLocale(): Locale {
  return localeOf(useLocation().pathname);
}

/** t(…) for the interface: the reader's UI Locale (en by default, ru, or zh). Use for buttons, menus, labels and status. */
export function useT(): Translate {
  return uiTranslator(useUiLocale());
}

/** t(…) for route meta() titles and descriptions: follows the UI Locale (en by default, ru, or zh; /en/* stays en). */
export function metaT(locale: Locale): Translate {
  return uiTranslator(locale === "en" ? "en" : currentUiLocale());
}

/**
 * t(…) for text that describes the page's content (its edition, language or publication): the address decides,
 * never the UI Locale. Use it for labels such as "正文 · 原文" that name what the reader is looking at.
 */
export function useContentT(): Translate {
  return translator(useLocale());
}

/** A feed's address for a page in this language: English pages offer the English feeds (/en/feed…), on a site with an English edition. */
export function feedPath(path: string, locale: Locale): string {
  return ENGLISH ? inLanguage(path, locale) : path;
}

/** A share image's address for a page in this language: English pages show the English cards (/og/en/…). */
export function ogPath(path: string, locale: Locale): string {
  return locale === "en" && ENGLISH && path.startsWith("/og/") ? `/og/en/${path.slice(4)}` : path;
}

/** A page's path in the other language: what the language switch links to; null when there is no such page. */
export function counterpart(pathname: string, to: Locale): string | null {
  if (to === "zh") return pagePath(pathname);
  if (localeOf(pathname) === "en") return pathname;
  return hasEnglish(pathname) ? inLanguage(pathname, to) : null;
}
