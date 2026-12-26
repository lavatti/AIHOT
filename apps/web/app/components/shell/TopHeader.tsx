import { useEffect, useRef, useState } from "react";
import { Form } from "react-router";
import { SITE } from "@aihot/site";
import { IconMoon, IconSearch, IconSun } from "../icons";
import { CompactLanguageSwitch, useVisibleUiOptions } from "./LanguageSwitch";
import { openSearch } from "../../features/search/SearchOverlay";
import { addRecentSearch, applyTheme, getThemePreference, resolvedTheme, setThemePreference, watchAppearance } from "../../lib/local-state";
import { useHydrated } from "../../lib/hydration";
import { Link } from "../../lib/link";
import { localizePath, useLocale, useT, zh } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale.ts";

type PublicAuthSession = {
  enabled: boolean;
  user: { sub: string; name: string | null; email: string | null; picture: string | null } | null;
};

/** Compact 1-click Light/Dark theme toggle synced with document data-theme. */
function HeaderThemeToggle() {
  const t = useT();
  const hydrated = useHydrated();
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const sync = () => {
      const attr = document.documentElement.getAttribute("data-theme");
      setTheme(attr === "dark" ? "dark" : resolvedTheme(getThemePreference()));
    };
    sync();
    return watchAppearance((change) => {
      if (change === "theme") sync();
    });
  }, []);

  const isDark = hydrated && theme === "dark";
  const label = isDark ? t("浅色", "Light") : t("深色", "Dark");

  return (
    <button
      type="button"
      data-testid="header-theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => {
        const next: "light" | "dark" = isDark ? "light" : "dark";
        setThemePreference(next);
        applyTheme(next, false);
        setTheme(next);
      }}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-2 shadow-[var(--shadow-card)] transition-colors hover:bg-bg-sunk hover:text-ink"
    >
      {isDark ? <IconSun size={15} /> : <IconMoon size={15} />}
    </button>
  );
}

/**
 * Compact sticky top utility header aligned with the centered desktop workspace.
 * Houses the live edition indicator, quick search bar (Ctrl+K), 1-click theme toggle,
 * optional OIDC Sign in / user pill, and the EN/RU/中文 switcher.
 */
export function TopHeader() {
  const t = useT();
  const locale = useLocale();
  const uiLocale = useUiLocale();
  const options = useVisibleUiOptions();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [session, setSession] = useState<PublicAuthSession | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/oidc/session", { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PublicAuthSession>) : null))
      .then((data) => {
        if (data && typeof data.enabled === "boolean") setSession(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // Global Ctrl+K / Cmd+K focuses the header search on desktop or opens SearchOverlay on mobile.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === "TEXTAREA" || target.isContentEditable)) return;
        e.preventDefault();
        if (window.matchMedia("(min-width: 640px)").matches && searchInputRef.current) {
          searchInputRef.current.focus();
          searchInputRef.current.select();
        } else {
          openSearch("");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const editionLabel =
    uiLocale === "ru"
      ? "Живая лента"
      : uiLocale === "zh"
        ? zh("实时简报")
        : "Live Dispatch";

  return (
    <header className="relative z-30 h-13 shrink-0 border-b border-line bg-bg/85 backdrop-blur-md lg:sticky lg:top-0 lg:z-40">
      <div className="mx-auto flex h-full w-full max-w-[1380px] items-center justify-between gap-2 px-4 sm:gap-3 lg:px-6">
        {/* Left: Live pulse dot + site name + edition label */}
        <Link
          to="/"
          className="flex min-w-0 shrink items-center gap-2 text-ui-label font-semibold text-ink transition-opacity hover:opacity-80"
        >
          <span className="relative flex size-2 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-ok" />
          </span>
          <span className="truncate">{SITE.name}</span>
          <span className="hidden text-ink-4 sm:inline" aria-hidden="true">·</span>
          <span className="hidden truncate text-ui-caption font-medium text-ink-3 sm:inline">{editionLabel}</span>
        </Link>

        {/* Center: Quick search form (sm+) */}
        <Form
          method="get"
          action={localizePath("/all", locale)}
          role="search"
          onSubmit={(e) => {
            const q = searchInputRef.current?.value.trim() ?? "";
            if (!q) {
              e.preventDefault();
              searchInputRef.current?.focus();
              return;
            }
            addRecentSearch(q);
          }}
          className="relative hidden w-full max-w-[360px] flex-1 sm:flex"
        >
          <span className="sr-only">{t("搜索标题和摘要", "Search titles and summaries")}</span>
          <IconSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-4" />
          <input
            ref={searchInputRef}
            name="q"
            type="search"
            maxLength={200}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t("搜索标题、摘要…", "Search titles, summaries…")}
            className="h-8 w-full rounded-full border border-line bg-surface pl-8 pr-16 text-ui-caption text-ink shadow-[var(--shadow-card)] outline-none transition-colors placeholder:text-ink-4 hover:border-line-strong focus:border-accent [&::-webkit-search-cancel-button]:hidden"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center rounded border border-line bg-bg-sunk px-1.5 py-0.5 text-ui-micro-6 font-medium leading-none text-ink-4 md:inline-flex">
            Ctrl+K
          </kbd>
        </Form>

        {/* Right: mobile search trigger, 1-click theme toggle, optional auth pill, language switch */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            aria-label={t("搜索", "Search")}
            onClick={(e) => openSearch("", e.currentTarget)}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-2 shadow-[var(--shadow-card)] transition-colors hover:bg-bg-sunk hover:text-ink sm:hidden"
          >
            <IconSearch size={15} />
          </button>

          <HeaderThemeToggle />

          {session?.enabled && (
            session.user ? (
              <Link
                to="/more"
                data-testid="public-auth-user"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-ui-caption-sm font-medium leading-tight text-ink-2 shadow-[var(--shadow-card)] transition-colors hover:bg-bg-sunk hover:text-ink"
              >
                {session.user.picture ? (
                  <img src={session.user.picture} alt="" className="size-4 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-soft text-ui-micro-7 font-semibold text-accent">
                    {(session.user.name || session.user.email || "U").slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden max-w-[110px] truncate sm:inline">{session.user.name || session.user.email || t("账号", "Account")}</span>
              </Link>
            ) : (
              <a
                href="/api/auth/oidc/login"
                data-testid="public-sign-in"
                className="inline-flex h-8 shrink-0 items-center rounded-full border border-line bg-surface px-2.5 text-ui-caption-sm font-medium leading-tight text-ink-2 shadow-[var(--shadow-card)] transition-colors hover:bg-bg-sunk hover:text-ink"
              >
                {t("登录", "Sign in")}
              </a>
            )
          )}

          <div data-testid="public-lang-bar" className="flex shrink-0 items-center">
            {options.length > 1 && <CompactLanguageSwitch />}
          </div>
        </div>
      </div>
    </header>
  );
}
