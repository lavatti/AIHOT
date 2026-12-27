import { redirect, useLoaderData, useRouteLoaderData } from "react-router";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/home";
import type { loader as rootLoader } from "../root";
import type { TimelineResponse } from "@aihot/contracts/site";
import { displayTagUi } from "@aihot/contracts/taxonomy";
import { RU_TAXONOMY } from "@aihot/contracts/locales/ru-taxonomy";
import { cachedPage, loadOr404, pagePathname } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { filterParams, hasFeedFilters, itemListLd, listPath, pageMeta, readFilters, siteLd } from "../lib/seo";
import { hotInNav } from "../components/shell/nav";
import { IconArrowRight, IconChart } from "../components/icons";
import { Link } from "../lib/link";
import type { Screen } from "../components/shell/screens";
import { Timeline } from "../features/feed/Timeline";
import { HotTopics } from "../features/feed/HotTopics";
import { ActiveFilters, CategoryTabs, FeedBar, TagClear } from "../features/feed/Filters";
import { IntelligenceHero, type HomeIndexItem, type HomeReportItem } from "../features/feed/IntelligenceHero";
import {apiIn, L, localeOf, localizePath, useT, metaT } from "../lib/i18n";
import { useUiLocale } from "../lib/ui-locale";

interface HomeCompaniesSummary {
  windowDays: number;
  companies: Array<{ id: string; hiringCount: number; layoffCount: number; rtoCount: number }>;
  skills: Array<{ id: string }>;
}

export const handle: Screen = { tab: "featured", name: L("精选", "Top Picks") };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const locale = localeOf(pagePathname(request));
  const q = url.searchParams.get("q");
  // Search lives on /all; keep the parameters so old links still land on results.
  if (q && q.trim()) throw redirect(localizePath(`/all${url.search}`, locale));
  const filters = readFilters(url.searchParams);
  const upstream = new Headers();
  const [data, indicesRes, reportsRes, companiesRes] = await Promise.all([
    loadOr404<TimelineResponse>(listPath(apiIn("/timeline", locale), filterParams(filters)), { responseHeaders: upstream, signal: request.signal }),
    loadOr404<{ indices?: HomeIndexItem[] }>("/api/indices", { signal: request.signal }).catch(() => null),
    loadOr404<{ reports?: HomeReportItem[] }>("/api/research-reports?limit=1", { signal: request.signal }).catch(() => null),
    loadOr404<HomeCompaniesSummary>("/api/companies?days=30", { signal: request.signal }).catch(() => null),
  ]);
  const indices = indicesRes?.indices ?? [];
  const latestReport = reportsRes?.reports?.[0] ?? null;
  const companies = companiesRes?.companies?.length
    ? {
        count: companiesRes.companies.length,
        hiring: companiesRes.companies.reduce((sum, c) => sum + (c.hiringCount || 0), 0),
        layoffs: companiesRes.companies.reduce((sum, c) => sum + (c.layoffCount || 0), 0),
        rto: companiesRes.companies.reduce((sum, c) => sum + (c.rtoCount || 0), 0),
        skills: companiesRes.skills?.length ?? 0,
      }
    : null;
  // A minute at most, here and on /all: new selections must not wait longer at the edge or in a browser.
  return cachedPage(60, { data, filters, indices, latestReport, companies }, upstream);
}

export function meta({ loaderData, location }: Route.MetaArgs) {
  const locale = localeOf(location.pathname);
  const t = metaT(locale);
  const path = listPath("/", loaderData ? filterParams(loaderData.filters) : {});
  const titles = loaderData?.data.cards.map((c) => c.item.title) ?? [];
  const jsonLd = path === "/" ? [...siteLd(locale), itemListLd("/", t("精选", "Top Picks"), titles, locale)] : undefined;
  const tags = pageMeta({
    locale,
    path,
    markdown: path === "/" ? "/api/v1/agent/latest" : undefined,
    markdownEn: path === "/" ? "/api/v1/agent/latest?lang=en" : undefined,
    noindex: hasFeedFilters(loaderData?.filters),
    jsonLd,
  });
  // Webmaster platforms look for their verification tag on the (Chinese) home page only.
  if (path !== "/" || locale === "en") return tags;
  return [...tags, ...Object.entries(SITE.siteVerification).map(([name, content]) => ({ name, content }))];
}

export default function Home() {
  const { data, filters, indices, latestReport, companies } = useLoaderData<typeof loader>();
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const t = useT();
  const uiLocale = useUiLocale();
  const shownTag = filters.tag ? displayTagUi(filters.tag, uiLocale, RU_TAXONOMY) : null;
  const layoutTheme = root?.appearance?.layout ?? "editorial-hero";
  const unfiltered = !hasFeedFilters(filters);
  const showHero = layoutTheme === "editorial-hero" && unfiltered;
  const pick = <T,>(en: T, ru: T): T => (uiLocale === "ru" ? ru : en);
  return (
    <div className="pb-6" data-layout-theme={layoutTheme}>
      {/* Phones: the bar (精选 | 全部, filter, search), the filter in use, today's hot topics, the feed. */}
      <FeedBar base="/" category={filters.category} channel={filters.channel} />
      <ActiveFilters base="/" category={filters.category} channel={filters.channel} tag={filters.tag} />
      {showHero && <IntelligenceHero indices={indices} latestReport={latestReport} />}
      {unfiltered && data.hot && data.hot.length > 0 && hotInNav && <HotTopics entries={data.hot} />}
      {unfiltered && companies && (
        <Link
          to="/companies"
          className="group mb-4 flex items-center gap-3.5 rounded-card border border-line border-l-4 border-l-accent bg-accent-softer/60 px-4 py-3 transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 lg:mb-5 dark:bg-accent-soft/25"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-tile bg-accent-soft text-accent">
            <IconChart size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-ui-body-sm font-semibold text-ink transition-colors group-hover:text-accent">
                {pick("Workplace signals", "Сигналы работодателей")}
              </span>
              <span className="text-ui-caption text-ink-3 tabular-nums">
                {pick(
                  `${companies.count} employers · 30d`,
                  `${companies.count} компаний · 30 дн.`,
                )}
              </span>
            </div>
            <p className="mt-0.5 line-clamp-1 text-ui-caption text-ink-3 tabular-nums">
              {pick(
                `Hiring ${companies.hiring} · Layoffs ${companies.layoffs} · RTO ${companies.rto}${companies.skills ? ` · ${companies.skills} skills tracked` : ""}`,
                `Найм ${companies.hiring} · Сокращения ${companies.layoffs} · RTO ${companies.rto}${companies.skills ? ` · ${companies.skills} навыков` : ""}`,
              )}
            </p>
          </div>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-ink-3 transition-colors group-hover:border-accent group-hover:text-accent" aria-hidden="true">
            <IconArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}
      <div className="lg:flex lg:items-center lg:gap-1.5">
        <h1 className="sr-only lg:not-sr-only lg:text-ui-heading-lg lg:font-semibold lg:leading-[1.3] lg:text-ink">
          {shownTag ? `#${shownTag}` : t("精选", "Top Picks")}
        </h1>
        {filters.tag && <TagClear base="/" tag={filters.tag} />}
      </div>
      <div className="mb-5 mt-4 hidden items-center lg:flex">
        <CategoryTabs base="/" category={filters.category} channel={filters.channel} layoutId="home-cat-desk" className="min-w-0" />
      </div>

      <Timeline initial={data} filters={data.filters} />
    </div>
  );
}
