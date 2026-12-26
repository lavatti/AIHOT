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
import type { Screen } from "../components/shell/screens";
import { Timeline } from "../features/feed/Timeline";
import { HotTopics } from "../features/feed/HotTopics";
import { ActiveFilters, CategoryTabs, FeedBar, TagClear } from "../features/feed/Filters";
import { IntelligenceHero, type HomeIndexItem, type HomeReportItem } from "../features/feed/IntelligenceHero";
import {apiIn, L, localeOf, localizePath, useT, metaT } from "../lib/i18n";
import { useUiLocale } from "../lib/ui-locale";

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
  const [data, indicesRes, reportsRes] = await Promise.all([
    loadOr404<TimelineResponse>(listPath(apiIn("/timeline", locale), filterParams(filters)), { responseHeaders: upstream, signal: request.signal }),
    loadOr404<{ indices?: HomeIndexItem[] }>("/api/indices", { signal: request.signal }).catch(() => null),
    loadOr404<{ reports?: HomeReportItem[] }>("/api/research-reports?limit=1", { signal: request.signal }).catch(() => null),
  ]);
  const indices = indicesRes?.indices ?? [];
  const latestReport = reportsRes?.reports?.[0] ?? null;
  // A minute at most, here and on /all: new selections must not wait longer at the edge or in a browser.
  return cachedPage(60, { data, filters, indices, latestReport }, upstream);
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
  const { data, filters, indices, latestReport } = useLoaderData<typeof loader>();
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const t = useT();
  const shownTag = filters.tag ? displayTagUi(filters.tag, useUiLocale(), RU_TAXONOMY) : null;
  const layoutTheme = root?.appearance?.layout ?? "editorial-hero";
  const showHero = layoutTheme === "editorial-hero" && !hasFeedFilters(filters);
  return (
    <div className="pb-6" data-layout-theme={layoutTheme}>
      {/* Phones: the bar (精选 | 全部, filter, search), the filter in use, today's hot topics, the feed. */}
      <FeedBar base="/" category={filters.category} channel={filters.channel} />
      <ActiveFilters base="/" category={filters.category} channel={filters.channel} tag={filters.tag} />
      {showHero && <IntelligenceHero indices={indices} latestReport={latestReport} />}
      <div className="lg:flex lg:items-center lg:gap-1.5">
        <h1 className="sr-only lg:not-sr-only lg:text-ui-heading-lg lg:font-semibold lg:leading-[1.3] lg:text-ink">
          {shownTag ? `#${shownTag}` : t("精选", "Top Picks")}
        </h1>
        {filters.tag && <TagClear base="/" tag={filters.tag} />}
      </div>
      <div className="mb-5 mt-4 hidden items-center lg:flex">
        <CategoryTabs base="/" category={filters.category} channel={filters.channel} layoutId="home-cat-desk" className="min-w-0" />
      </div>

      {data.hot && hotInNav && <HotTopics entries={data.hot} />}

      <Timeline initial={data} filters={data.filters} />
    </div>
  );
}
