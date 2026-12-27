import { useLoaderData } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { useUiLocale } from "@aihot/web/lib/ui-locale";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";

interface IndustriesResponse {
  industries: Array<{
    slug: string;
    name: string;
    sector_group: string;
    description: string;
    article_count: number;
    signals_7d?: number;
    hiring_count?: number;
    layoff_count?: number;
    rto_count?: number;
  }>;
}

export async function loader() {
  return loadOr404<IndustriesResponse>("/api/industries");
}

export function meta({ location }: { location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  return pageMeta({
    locale: "en",
    title: mt(L("行业洞察", "Industry Intelligence")),
    description: mt(L(
      "按行业聚合的招聘、裁员、薪酬与监管信号。",
      "Hiring, layoff, compensation, and regulatory signals grouped by industry sector.",
    )),
    path: "/industries",
  });
}

export default function IndustriesPage() {
  const t = useT();
  const isRu = useUiLocale() === "ru";
  const { industries } = useLoaderData<typeof loader>();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-8">
        <p className="text-ui-caption uppercase tracking-wider text-accent">
          {t("市场洞察", "Intelligence")}
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-ink-1">
          {t("行业劳动力洞察", "Industry Labour Intelligence")}
        </h1>
        <p className="mt-2 text-ui-body text-ink-2">
          {t(
            "按行业聚合的招聘、裁员、薪酬与监管信号。",
            "Hiring, layoff, compensation, and regulatory signals grouped by industry sector.",
          )}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {industries.map((ind) => (
          <Link
            key={ind.slug}
            to={`/industries/${ind.slug}`}
            className="group rounded-card border border-line bg-surface-1 p-5 transition hover:border-accent/50 hover:bg-surface-2"
          >
            <div className="flex items-center justify-between text-ui-caption text-ink-3">
              <span>{ind.sector_group}</span>
              <span className="font-mono tabular-nums font-medium text-ink-2">
                {ind.article_count} {t("条信号", "signals")}
                {typeof ind.signals_7d === "number" && ind.signals_7d > 0 ? ` · ${ind.signals_7d} / 7d` : ""}
              </span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-ink-1 group-hover:text-accent">
              {ind.name}
            </h2>
            <p className="mt-2 text-ui-caption text-ink-2">{ind.description}</p>
            {(ind.hiring_count || ind.layoff_count || ind.rto_count) ? (
              <div className="mt-3 flex flex-wrap gap-1.5 text-ui-caption tabular-nums">
                {ind.hiring_count ? (
                  <span className="rounded-full border border-ok/35 bg-ok/10 px-2 py-0.5 font-medium text-ok">
                    ↑ {ind.hiring_count} {isRu ? "найм" : "hiring"}
                  </span>
                ) : null}
                {ind.layoff_count ? (
                  <span className="rounded-full border border-hot/35 bg-hot/10 px-2 py-0.5 font-medium text-hot">
                    ↓ {ind.layoff_count} {isRu ? "сокр." : "layoffs"}
                  </span>
                ) : null}
                {ind.rto_count ? (
                  <span className="rounded-full border border-accent/35 bg-accent-softer px-2 py-0.5 font-medium text-accent">
                    {ind.rto_count} RTO
                  </span>
                ) : null}
              </div>
            ) : null}
          </Link>
        ))}
      </div>
    </main>
  );
}
