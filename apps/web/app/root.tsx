import {
  isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, useNavigation, useRevalidator, useRouteError, useRouteLoaderData, type ShouldRevalidateFunction,
} from "react-router";
import { latestVersion } from "./lib/changelog-version.server";
import { SITE } from "@aihot/site";
import { resolveCommitSha } from "./lib/release.server";
import { checkAvailableUpdate } from "./lib/update-check.server";
import { RingMark } from "@aihot/site/brand/Logo.tsx";
import { useEffect, useState, type ReactNode } from "react";
import type { Route } from "./+types/root";
import "./app.css";
import { Sidebar } from "./components/shell/Sidebar";
import { TabBar } from "./components/shell/TabBar";
import { PullToRefresh } from "./components/shell/PullToRefresh";
import { usePageTransition } from "./components/shell/transitions";
import { useDisclosureMotion } from "./lib/disclosure";
import { SearchOverlay } from "./features/search/SearchOverlay";
import { BackToTop, NavigationProgress, refreshAsked } from "./components/shell/Chrome";
import { EnglishHint } from "./components/shell/EnglishHint";
import { CompactLanguageSwitch, useVisibleUiOptions } from "./components/shell/LanguageSwitch";
import { buttonClass } from "./components/ui/Controls";
import { rememberPage, APPEARANCE_BOOT_SCRIPT, THEME_COLOR, useAppearanceSync } from "./lib/local-state";
import { buildCustomThemeCss, CUSTOM_THEME_STYLE_ID } from "./lib/appearance";
import { apiGet, documentRead } from "./lib/api.server";
import { DEFAULT_DARK_PALETTE, DEFAULT_LIGHT_PALETTE, type SiteMeta } from "@aihot/contracts/site";
import { UI_LOCALES } from "@aihot/contracts/ui-locale";
import { setUiLocale, useUiLocale } from "./lib/ui-locale.ts";
import { streamsLoaderScript, TEXT_ENCODER_STREAM_BOOT_SCRIPT } from "./lib/stream-compat";
import streamsPonyfillUrl from "web-streams-polyfill/dist/ponyfill.js?url&no-inline";
import { useHydrated, useHydratedFlag } from "./lib/hydration";
import { titled } from "./lib/seo";
import { webModules } from "./site-modules";
import { Link } from "./lib/link";
import { feedPath, localeOf, metaT, useContentT, useLocale, useT } from "./lib/i18n";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
  { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
  { rel: "icon", type: "image/png", sizes: "512x512", href: "/icon.png" },
  { rel: "apple-touch-icon", href: "/apple-icon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
];

/** The release rendering this document: once a newer one is deployed, a render error reloads the page (entry.client). */
export async function loader({ request, context }: Route.LoaderArgs) {
  for (const m of webModules()) {
    const headers = m.root?.documentHeaders?.(request);
    if (headers) context.set(documentRead, { ...context.get(documentRead), ...headers });
  }
  const sha = resolveCommitSha();
  const meta = await apiGet<SiteMeta>("/api/site/meta").catch(() => null);
  return {
    changelogVersion: latestVersion,
    enabledUiLocales: meta?.enabledUiLocales ?? [...UI_LOCALES],
    adminUiLocales: meta?.adminUiLocales ?? [...UI_LOCALES],
    appearance: meta?.appearance ?? { mode: "default" as const, light: { ...DEFAULT_LIGHT_PALETTE }, dark: { ...DEFAULT_DARK_PALETTE } },
    release: process.env.AIHOT_RELEASE ?? null,
    commit: sha !== "unknown" ? sha.slice(0, 7) : null,
    update: await checkAvailableUpdate(sha),
  };
}

export const shouldRevalidate: ShouldRevalidateFunction = ({ currentUrl, nextUrl, formMethod }) =>
  currentUrl.pathname === nextUrl.pathname || Boolean(formMethod);

export function Layout({ children }: { children: React.ReactNode }) {
  const site = useRouteLoaderData<typeof loader>("root");
  const { pathname } = useLocation();
  const [documentRelease] = useState(site?.release ?? null);
  const locale = useLocale();
  const uiLocale = useUiLocale();
  const enabledUiLocales = site?.enabledUiLocales ?? [...UI_LOCALES];
  const adminUiLocales = site?.adminUiLocales ?? [...UI_LOCALES];
  const activeAllowedLocales = (pathname.startsWith("/admin") ? adminUiLocales : enabledUiLocales)
    .filter((l) => !(l === "zh" && SITE.locale === "en"));
  const appearance = site?.appearance;
  // The feed's title names the site's content, so it follows the address, not the interface language.
  const t = useContentT();
  // If the stored UI locale was disabled for this surface (public vs admin), fall back to English.
  useEffect(() => {
    if (!activeAllowedLocales.includes(uiLocale)) {
      setUiLocale("en");
    }
  }, [activeAllowedLocales, uiLocale]);
  // The interface language is a separate attribute from the content's: fonts read it (app.css), <html lang> does not.
  useEffect(() => { document.documentElement.setAttribute("data-ui-locale", uiLocale); }, [uiLocale]);
  const customThemeCss = buildCustomThemeCss(appearance);
  return (
    <html
      lang={locale === "en" ? "en" : SITE.locale}
      suppressHydrationWarning
    >
      <head>
        <meta charSet="utf-8" />
        {documentRelease && <meta name="aihot-release" content={documentRelease} />}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content={appearance?.mode === "custom" ? appearance.light.bg : THEME_COLOR.light} />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content={appearance?.mode === "custom" ? (appearance.dark?.bg ?? THEME_COLOR.dark) : THEME_COLOR.dark} />
        <meta name="apple-mobile-web-app-title" content={SITE.name} />
        <script dangerouslySetInnerHTML={{ __html: streamsLoaderScript(streamsPonyfillUrl) }} />
        <script dangerouslySetInnerHTML={{ __html: TEXT_ENCODER_STREAM_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
        {webModules().map((m) => m.root?.bootScript && <script key={m.name} dangerouslySetInnerHTML={{ __html: m.root.bootScript }} />)}
        <Meta />
        <Links />
        {customThemeCss && <style id={CUSTOM_THEME_STYLE_ID} dangerouslySetInnerHTML={{ __html: customThemeCss }} />}
        <link rel="alternate" type="application/rss+xml" title={SITE.locale === "en" ? `${SITE.name} — Top Picks` : t(`${SITE.name} — 精选`, `${SITE.name} — Top Picks`)} href={feedPath("/feed.xml", locale)} />
      </head>
      <body>
        {children}
        <ScrollRestoration getKey={(location) => location.key} />
        <Scripts />
      </body>
    </html>
  );
}

/** Only a page nobody matched falls back to this; every page names itself. */
export function meta({ error, location }: Route.MetaArgs) {
  if (!error) return [];
  const t = metaT(localeOf(location.pathname));
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const label = status === 410
    ? t("页面已下架", "Page removed")
    : status === 404
      ? t("页面不存在", "Page not found")
      : t("暂时无法加载", "Can't load this page");
  return [{ title: titled(label) }, { name: "robots", content: "noindex" }];
}

type PublicAuthSession = {
  enabled: boolean;
  user: { sub: string; name: string | null; email: string | null; picture: string | null } | null;
};

/** Compact always-visible public UI language switcher and optional OIDC Sign in (top-right). */
function PublicLanguageBar() {
  const t = useT();
  const options = useVisibleUiOptions();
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

  if (options.length <= 1 && !session?.enabled) return null;
  return (
    <div className="mb-2 flex items-center justify-end gap-2 lg:mb-3" data-testid="public-lang-bar">
      {session?.enabled && (
        session.user ? (
          <Link
            to="/more"
            data-testid="public-auth-user"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-ui-caption-sm font-medium leading-tight text-ink-2 shadow-[var(--shadow-card)] transition-colors hover:bg-bg-sunk hover:text-ink"
          >
            {session.user.picture ? (
              <img src={session.user.picture} alt="" className="size-4 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-soft text-ui-micro-7 font-semibold text-accent">
                {(session.user.name || session.user.email || "U").slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="max-w-[120px] truncate">{session.user.name || session.user.email || t("账号", "Account")}</span>
          </Link>
        ) : (
          <a
            href="/api/auth/oidc/login"
            data-testid="public-sign-in"
            className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-1 text-ui-caption-sm font-medium leading-tight text-ink-2 shadow-[var(--shadow-card)] transition-colors hover:bg-bg-sunk hover:text-ink"
          >
            {t("登录", "Sign in")}
          </a>
        )
      )}
      {options.length > 1 && <CompactLanguageSwitch />}
    </div>
  );
}

/** Sidebar, main column and phone tab bar around a page (or an error). */
function SiteShell({ changelogVersion, children }: { changelogVersion: string | null; children: ReactNode }) {
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const asked = revalidator.state === "loading" && refreshAsked.current;
  const t = useT();
  const uiLocale = useUiLocale();
  // The phone search and pull-to-refresh are client-side, mounted once the page is interactive.
  const interactive = useHydrated();
  return (
    // The desktop shell also opens on large phones held sideways, where the notch takes a side: the whole
    // shell keeps clear of it (the phone shell does so through its gutters).
    <div lang={uiLocale} className="flex min-h-dvh lg:pl-[env(safe-area-inset-left)] lg:pr-[env(safe-area-inset-right)]">
      <NavigationProgress active={navigation.state === "loading" || asked} immediate={asked} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">
        {t("跳到正文", "Skip to content")}
      </a>
      <Sidebar changelogVersion={changelogVersion} />
      {/* Phone shell (≤ 699px): each page's top bar (PhoneBar), one centred column, the tab bar below.
          Desktop: the page fills the main area up to the list width (--page-max-wide), centred beyond it. */}
      <main id="main" className="min-w-0 flex-1 pb-[calc(72px+env(safe-area-inset-bottom))] lg:px-5 lg:pb-[72px] lg:pt-6 wide:px-7">
        <div className="mx-auto w-full max-w-[640px] pl-[var(--gutter-l)] pr-[var(--gutter-r)] lg:max-w-[var(--page-max-wide)] lg:px-0">
          <PublicLanguageBar />
          {webModules().map((m) => m.root?.Top && <m.root.Top key={m.name} />)}
          {children}
        </div>
      </main>
      <TabBar changelogVersion={changelogVersion} />
      {interactive && <SearchOverlay />}
      {interactive && <PullToRefresh />}
      <BackToTop />
      <EnglishHint />
    </div>
  );
}

export default function App() {
  const meta = useLoaderData<typeof loader>();
  useHydratedFlag();
  useAppearanceSync();
  const { pathname, search } = useLocation();
  useEffect(() => rememberPage(pathname + search), [pathname, search]);
  usePageTransition();
  useDisclosureMotion();
  // iOS Safari only shows :active (pressed) styles once the document listens for touches.
  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);
  // The admin pages, the engine's and the modules', have their own chrome.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <Outlet />;
  return (
    <>
      <SiteShell changelogVersion={meta.changelogVersion}>
        <Outlet />
      </SiteShell>
      {webModules().map((m) => m.root?.Bottom && <m.root.Bottom key={m.name} />)}
    </>
  );
}

export function ErrorBoundary() {
  useAppearanceSync();
  const error = useRouteError();
  const site = useRouteLoaderData<typeof loader>("root");
  const { pathname, search, hash } = useLocation();
  const t = useT();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const missing = status === 404 || status === 410;
  const gone = status === 410;
  useEffect(() => {
    if (!isRouteErrorResponse(error)) {
      (window as Window & { __aihotReportError?: (err: unknown, phase: string) => void }).__aihotReportError?.(error, "boundary");
    }
  }, [error]);
  const body = (
    <div className="flex min-h-[70vh] items-center justify-center px-2 py-16">
      <div className="max-w-sm text-center">
        <RingMark className="mx-auto mb-5 size-10 text-accent" />
        <div className="mono text-ui-caption text-ink-4">{status}</div>
        <h1 className="mt-1.5 text-ui-heading font-bold text-ink">
          {gone ? t("这条内容已下架", "This page has been removed") : missing ? t("找不到这个页面", "Page not found") : t("暂时无法加载", "Can't load this page")}
        </h1>
        <p className="mt-2 text-ui-label-lg leading-relaxed text-ink-3">
          {gone
            ? t("这条内容已经下架或撤回，可以去看看最新动态。", "This page has been removed or withdrawn. Browse the latest news instead.")
            : missing
              ? t("链接可能有误，或者这条内容已经下架。", "The link may be wrong, or this page has been taken down.")
              : t("页面暂时无法显示，请重新加载后再试。", "Something went wrong while loading this page. Reload and try again.")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {!missing && <Link reloadDocument to={pathname + search + hash} className={buttonClass("primary")}>
            {t("重新加载", "Reload")}
          </Link>}
          <Link reloadDocument to="/" className={buttonClass(missing ? "primary" : "secondary")}>
            {t("回到精选", "Back to Top Picks")}
          </Link>
          <Link reloadDocument to="/all" className={buttonClass("secondary")}>
            {t("浏览全部动态", "Browse all news")}
          </Link>
        </div>
      </div>
    </div>
  );
  // Admin errors stay out of the site's shell too.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return body;
  // The modules' parts after the page stay: a gray page's 404 is where someone on the preview list signs in.
  return (
    <>
      <SiteShell changelogVersion={site?.changelogVersion ?? null}>{body}</SiteShell>
      {webModules().map((m) => m.root?.Bottom && <m.root.Bottom key={m.name} />)}
    </>
  );
}
