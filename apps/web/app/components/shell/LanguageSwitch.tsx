import { useLocation, useRouteLoaderData } from "react-router";
import { SITE } from "@aihot/site";
import { ENGLISH } from "@aihot/contracts/english";
import { counterpart, useLocale, useT, zh, type Locale } from "../../lib/i18n";
import { dismissEnglishHint } from "./EnglishHint";
import { UI_LOCALES, type UiLocale } from "@aihot/contracts/ui-locale";
import { setUiLocale, useUiLocale } from "../../lib/ui-locale.ts";

/** Each language named in itself. */
const OPTIONS: Array<{ key: Locale; label: string; lang: string }> = [
  { key: "zh", label: zh("中文"), lang: SITE.locale },
  { key: "en", label: "English", lang: "en" },
];

/**
 * The page in the other language (更多 menu, 我的), on a site with an English edition. The address decides the
 * language (lib/i18n.ts), so each option is a link to this page at the other address, its query and anchor kept; a
 * page with no English edition leads to the English home. Plain links: the whole page changes language at once.
 * Choosing 中文 also says no to the English hint (EnglishHint) in this browser.
 */
export function LanguageSwitch({ className = "", compact = false, page }: { className?: string; compact?: boolean; page?: string }) {
  const t = useT();
  const locale = useLocale();
  const { pathname, search, hash } = useLocation();
  if (!ENGLISH) return null;
  const index = OPTIONS.findIndex((o) => o.key === locale);
  const href = (to: Locale) => {
    // A shared, queryless page supplies its canonical path for the rendered links.
    if (page) return counterpart(page, to) ?? "/en";
    const path = counterpart(pathname, to);
    return path ? `${path}${search}${hash}` : "/en";
  };
  return (
    <nav aria-label={t("语言", "Language")} className={`relative grid ${compact ? "h-7" : "h-[34px]"} grid-cols-2 rounded-full border border-line bg-bg-sunk p-[3px] ${className}`}>
      <span
        aria-hidden="true"
        className="absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full border border-line bg-surface shadow-[var(--shadow-card)]"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {OPTIONS.map((o) => (
        <a
          key={o.key}
          href={href(o.key)}
          lang={o.lang}
          hrefLang={o.lang}
          onClick={(e) => {
            // Choosing 中文 also says no to the English hint. The language already shown stays put: no reload.
            if (o.key === "zh") dismissEnglishHint();
            if (o.key === locale) e.preventDefault();
          }}
          aria-current={o.key === locale ? "page" : undefined}
          className={`relative z-10 flex items-center justify-center rounded-full ${compact ? "text-ui-caption" : "text-ui-label"} transition-colors touch:before:absolute touch:before:inset-x-0 touch:before:top-1/2 touch:before:h-11 touch:before:-translate-y-1/2 touch:before:content-[''] ${o.key === locale ? "text-ink" : "text-ink-4 hover:text-ink-2"}`}
        >
          {o.label}
        </a>
      ))}
    </nav>
  );
}

/** Each interface language named in itself. The interface language is a choice of words only: no link, no reload. */
const UI_OPTIONS: Array<{ key: UiLocale; label: string; lang: string }> = [
  { key: "en", label: "English", lang: "en" },
  { key: "ru", label: "Русский", lang: "ru" },
  { key: "zh", label: zh("中文"), lang: SITE.locale },
];

/**
 * The reader's interface language (更多 menu). It changes the words of the interface only: the address,
 * the articles, the feeds and every request stay as they are. Its choice is saved in this browser (aihot-ui-locale).
 * Disabled languages (configured in Admin Settings) are hidden on public pages; English is always enabled.
 */
export function useVisibleUiOptions() {
  const { pathname } = useLocation();
  const root = useRouteLoaderData("root") as { enabledUiLocales?: UiLocale[]; adminUiLocales?: UiLocale[] } | undefined;
  const enabled = pathname.startsWith("/admin")
    ? (root?.adminUiLocales ?? [...UI_LOCALES])
    : (root?.enabledUiLocales ?? [...UI_LOCALES]);
  return UI_OPTIONS.filter((o) => {
    if (o.key === "zh" && SITE.locale === "en") return false;
    return o.key === "en" || enabled.includes(o.key);
  });
}

export function CompactLanguageSwitch() {
  const t = useT();
  const uiLocale = useUiLocale();
  const options = useVisibleUiOptions();
  if (options.length <= 1) return null;
  const shortLabel = (key: string) => (key === "en" ? "EN" : key === "ru" ? "RU" : zh("中文"));
  return (
    <div
      role="group"
      aria-label={t("语言", "Language")}
      className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface p-0.5 shadow-[var(--shadow-card)]"
    >
      {options.map((o) => {
        const active = o.key === uiLocale;
        return (
          <button
            key={o.key}
            type="button"
            lang={o.lang}
            aria-pressed={active}
            onClick={() => setUiLocale(o.key)}
            className={`rounded-full px-2 py-0.5 text-ui-caption-sm font-medium leading-tight transition-colors ${
              active
                ? "bg-accent-soft text-accent"
                : "text-ink-3 hover:bg-bg-sunk hover:text-ink"
            }`}
          >
            {shortLabel(o.key)}
          </button>
        );
      })}
    </div>
  );
}

export function UiLanguageSwitch({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const t = useT();
  const ui = useUiLocale();
  const options = useVisibleUiOptions();
  if (options.length <= 1) return null;
  const index = Math.max(0, options.findIndex((o) => o.key === ui));
  const colsClass = options.length === 2 ? "grid-cols-2" : "grid-cols-3";
  const thumbWidth = options.length === 2 ? "w-[calc((100%-6px)/2)]" : "w-[calc((100%-6px)/3)]";
  return (
    <div role="group" aria-label={t("语言", "Language")} className={`relative grid ${compact ? "h-7" : "h-[34px]"} ${colsClass} rounded-full border border-line bg-bg-sunk p-[3px] ${className}`}>
      <span
        aria-hidden="true"
        className={`absolute inset-y-[3px] left-[3px] ${thumbWidth} rounded-full border border-line bg-surface shadow-[var(--shadow-card)]`}
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          lang={o.lang}
          aria-pressed={o.key === ui}
          onClick={() => setUiLocale(o.key)}
          className={`relative z-10 flex items-center justify-center rounded-full ${compact ? "text-ui-caption" : "text-ui-label"} transition-colors ${o.key === ui ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
