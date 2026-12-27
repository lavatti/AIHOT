import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { LinkedInShareKit } from "@aihot/web/components/ui/LinkedInShareKit";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { pageMeta, siteUrl } from "@aihot/web/lib/seo";
import { SITE } from "@aihot/site";

interface IndexDetailResponse {
  definition: { slug: string; name: string; description: string; methodology: string };
  series: Array<{
    index_slug: string;
    period_date: string;
    value: number;
    delta_7d: number;
    sample_size: number;
  }>;
}

export async function loader({ params }: LoaderFunctionArgs) {
  return loadOr404<IndexDetailResponse>(`/api/indices/${encodeURIComponent(params.slug ?? "")}`);
}

export function meta({ data, location }: { data?: IndexDetailResponse; location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  const slug = data?.definition.slug ?? "";
  return pageMeta({
    locale: "en",
    title: data?.definition.name ?? mt(L("劳动力市场指数", "Labour Market Indices")),
    description: data?.definition.description ?? mt(L(
      "基于已核验劳动力新闻与事实信号计算的 0-100 滚动指数。",
      "Deterministic 0-100 rolling indices computed from verified labour-market publications and fact signals.",
    )),
    path: `/indices/${slug}`,
    image: slug ? `/og/indices/${slug}.png` : "/og/indices.png",
  });
}

export default function LaborIndexDetailPage() {
  const t = useT();
  const { definition, series } = useLoaderData<typeof loader>();
  const latest = series[0] ?? null;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4">
        <Link to="/indices" className="text-ui-caption text-accent hover:underline">
          ← {t("返回劳动力指数", "Back to Market Indices")}
        </Link>
      </div>
      <header className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-2xl font-semibold text-ink-1">{definition.name}</h1>
          <span className="font-mono text-3xl font-bold text-ink-1">
            {latest ? `${latest.value.toFixed(1)} / 100` : "—"}
          </span>
        </div>
        <p className="mt-2 text-ui-body text-ink-2">{definition.description}</p>
        <p className="mt-3 text-ui-caption text-ink-3">
          <strong>{t("计算方法", "Methodology")}:</strong> {definition.methodology}
        </p>
        <LinkedInShareKit
          className="mt-4"
          title={`${definition.name}${latest ? ` (${latest.value.toFixed(1)}/100)` : ""}`}
          summary={latest ? `${definition.description} Latest: ${latest.value.toFixed(1)}/100 (${latest.delta_7d >= 0 ? "+" : ""}${latest.delta_7d.toFixed(1)} vs 7d, n=${latest.sample_size}).` : definition.description}
          sourceName={SITE.name}
          canonicalUrl={`${siteUrl()}/indices/${definition.slug}`}
        />
      </header>

      <section className="rounded-card border border-line bg-surface-1 p-5">
        <h2 className="mb-4 text-base font-semibold text-ink-1">{t("历史序列", "Historical Series")}</h2>
        {series.length === 0 ? (
          <p className="text-ui-caption text-ink-3">{t("暂无历史快照数据。", "No historical snapshots recorded yet.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-ui-caption">
              <thead>
                <tr className="border-b border-line text-ink-3">
                  <th className="py-2 pr-4">{t("日期", "Date")}</th>
                  <th className="py-2 pr-4">{t("指数值", "Value")}</th>
                  <th className="py-2 pr-4">{t("7日变化", "7d Delta")}</th>
                  <th className="py-2">{t("样本量", "Sample Size")}</th>
                </tr>
              </thead>
              <tbody>
                {series.map((p) => (
                  <tr key={p.period_date} className="border-b border-line/50">
                    <td className="py-2 pr-4 font-mono">{p.period_date}</td>
                    <td className="py-2 pr-4 font-mono font-medium">{p.value.toFixed(2)}</td>
                    <td className="py-2 pr-4 font-mono">{p.delta_7d >= 0 ? `+${p.delta_7d.toFixed(2)}` : p.delta_7d.toFixed(2)}</td>
                    <td className="py-2 font-mono">{p.sample_size}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
