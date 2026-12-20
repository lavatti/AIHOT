import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L, ogPath, translator, useLocale, useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";

interface ResearchReportListItem {
  id: number;
  slug: string;
  period_start: string;
  period_end: string;
  report_kind: string;
  title_en: string;
  title_zh: string;
  summary_en: string;
  summary_zh: string;
  body_en: { kpis: Array<{ label: string; value: string; delta?: string }> };
  body_zh: { kpis: Array<{ label: string; value: string; delta?: string }> };
  generation_mode: string;
  published_at: string | null;
  citation_count?: number;
}

export async function loader(_args: LoaderFunctionArgs) {
  return loadOr404<{ reports: ResearchReportListItem[] }>("/api/research-reports");
}

export function meta({ location }: { location: { pathname: string } }) {
  const locale = location.pathname.startsWith("/en") ? "en" : "zh";
  const mt = translator(locale);
  return pageMeta({
    locale,
    title: mt(L("深度研报", "Research Reports")),
    description: mt(L(
      "基于核验引文与劳动力市场指数的深度研究报告。",
      "Evidence-backed labour market research reports with verified citations and LinkedIn-ready takeaways.",
    )),
    path: "/reports",
    image: ogPath("/pages/site.png", locale),
  });
}

export default function ResearchReportsPage() {
  const t = useT();
  const locale = useLocale();
  const { reports } = useLoaderData<typeof loader>();
  const isEn = locale === "en";

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-8">
        <p className="text-ui-caption font-medium uppercase tracking-wider text-accent">
          {t("证据驱动研究", "Evidence-Backed Research")}
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-ink-1">
          {t("劳动力市场深度研报", "Labour Market Research Reports")}
        </h1>
        <p className="mt-2 text-ui-body text-ink-2">
          {t(
            "聚合市场指数、国家动态与核验信源，提供可引用数据与 LinkedIn 分享摘要。",
            "Synthesised from market indices, country signals, and verified publications with ready-to-share LinkedIn takeaways.",
          )}
        </p>
      </header>

      {reports.length === 0 ? (
        <section className="rounded-card border border-line bg-surface-1 p-6 text-ui-body text-ink-2">
          {t("暂无已发布研报，请稍后再来查看。", "No published research reports yet. Check back soon.")}
        </section>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => {
            const title = isEn ? report.title_en : report.title_zh;
            const summary = isEn ? report.summary_en : report.summary_zh;
            const kpis = (isEn ? report.body_en : report.body_zh).kpis.slice(0, 3);
            return (
              <Link
                key={report.slug}
                to={`/reports/${report.slug}`}
                className="block rounded-card border border-line bg-surface-1 p-5 transition hover:border-accent"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-ui-caption text-ink-3">
                  <span className="font-mono">
                    {report.period_start} – {report.period_end}
                  </span>
                  <span>
                    {report.citation_count ?? 0} {t("条核验引文", "verified citations")}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink-1">{title}</h2>
                <p className="mt-2 text-ui-body text-ink-2">{summary}</p>
                {kpis.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-3">
                    {kpis.map((kpi) => (
                      <div key={kpi.label} className="rounded border border-line-soft bg-surface-2 px-3 py-1.5">
                        <div className="text-ui-caption text-ink-3">{kpi.label}</div>
                        <div className="font-mono text-ui-body font-semibold text-ink-1">{kpi.value}</div>
                      </div>
                    ))}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}
