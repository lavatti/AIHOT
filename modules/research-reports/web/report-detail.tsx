import { extractRelatedDossiers } from "@aihot/contracts/dossiers";
import { useState } from "react";
import { useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { copyText } from "@aihot/web/lib/clipboard";
import { L, metaT, ogPath, useT, useUiLocale } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { breadcrumbLd, datasetLd, pageMeta, siteUrl } from "@aihot/web/lib/seo";

interface ReportCitation {
  citation_key: string;
  source_type: string;
  source_ref: string;
  title: string;
  source_name: string;
  url: string | null;
  published_at: string | null;
  excerpt: string | null;
}

interface ReportBody {
  kpis: Array<{ label: string; value: string; delta?: string }>;
  key_takeaways: Array<{ text: string; citation_keys: string[] }>;
  sections: Array<{ heading: string; paragraphs: string[] }>;
  methodology: string;
  limitations: string;
}

interface ReportDetailData {
  publicOrigin?: string | null;
  report: {
    id: number;
    slug: string;
    period_start: string;
    period_end: string;
    report_kind: string;
    title_en: string;
    title_zh: string;
    summary_en: string;
    summary_zh: string;
    body_en: ReportBody;
    body_zh: ReportBody;
    linkedin_post_en: string;
    linkedin_post_zh: string;
    inputs_hash: string;
    generation_mode: string;
    published_at: string | null;
  };
  citations: ReportCitation[];
}

export async function loader({ params }: LoaderFunctionArgs) {
  const data = await loadOr404<ReportDetailData>(`/api/research-reports/${encodeURIComponent(params.slug ?? "")}`);
  const publicOrigin = typeof process !== "undefined" ? (process.env.SITE_URL ?? "").replace(/\/+$/, "") || null : null;
  return { ...data, publicOrigin };
}

export function meta({ data, location }: { data?: ReportDetailData; location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  const r = data?.report;
  const slug = r?.slug ?? "";
  const title = r ? r.title_en : mt(L("深度研报", "Research Report"));
  const description = r ? r.summary_en : "";
  const path = `/reports/${slug}`;
  return pageMeta({
    locale: "en",
    title,
    description,
    path,
    type: "article",
    image: ogPath(`/research/${slug}.png`, "en"),
    jsonLd: r
      ? [
          datasetLd({
            locale: "en",
            path,
            name: title,
            description,
            dateModified: r.published_at ?? undefined,
          }),
          breadcrumbLd([
            { name: L("深度研报", "Research Reports"), path: "/reports" },
            { name: title, path },
          ], "en"),
        ]
      : undefined,
  });
}

function renderWithCitations(text: string) {
  const parts = text.split(/(\[C\d+\])/g);
  return parts.map((part, i) => {
    const m = /^\[(C\d+)\]$/.exec(part);
    if (!m) return <span key={i}>{part}</span>;
    const key = m[1]!;
    return (
      <a
        key={i}
        href={`#citation-${key}`}
        className="mx-0.5 inline-block rounded bg-surface-2 px-1.5 py-0.5 font-mono text-ui-caption text-accent hover:underline"
      >
        [{key}]
      </a>
    );
  });
}

export default function ResearchReportDetailPage() {
  const t = useT();
  const uiLocale = useUiLocale();
  const location = useLocation();
  const { report, citations, publicOrigin } = useLoaderData<typeof loader>();
  const [copied, setCopied] = useState(false);

  const isZh = uiLocale === "zh";
  const title = isZh ? report.title_zh : report.title_en;
  const summary = isZh ? report.summary_zh : report.summary_en;
  const body = isZh ? report.body_zh : report.body_en;
  const linkedinPost = isZh ? report.linkedin_post_zh : report.linkedin_post_en;
  const canonicalUrl = `${publicOrigin || siteUrl()}${location.pathname.startsWith("/en/") ? `/en/reports/${report.slug}` : `/reports/${report.slug}`}`;
  const shareTextWithUrl = `${linkedinPost}\n${canonicalUrl}`;
  const linkedinShareHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(canonicalUrl)}`;

  const handleCopy = () => {
    copyText(shareTextWithUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4">
        <Link to="/reports" className="text-ui-caption text-accent hover:underline">
          ← {t("返回研报列表", "Back to Research Reports")}
        </Link>
      </div>

      <header className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-ui-caption text-ink-3">
          <span className="font-mono">
            {report.period_start} – {report.period_end}
          </span>
          <span>
            {citations.length} {t("条核验引文", "verified citations")}
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-semibold text-ink-1">{title}</h1>
        <p className="mt-3 text-ui-body text-ink-2">{summary}</p>
      </header>

      {body.kpis.length > 0 && (
        <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {body.kpis.map((kpi) => (
            <div key={kpi.label} className="rounded-card border border-line bg-surface-1 p-4">
              <div className="text-ui-caption text-ink-3">{kpi.label}</div>
              <div className="mt-1 font-mono text-xl font-bold text-ink-1">{kpi.value}</div>
              {kpi.delta && <div className="mt-0.5 font-mono text-ui-caption text-ink-2">{kpi.delta}</div>}
            </div>
          ))}
        </section>
      )}

      <section className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <h2 className="text-lg font-semibold text-ink-1">{t("核心结论", "Key Takeaways")}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ui-body text-ink-1">
          {body.key_takeaways.map((item, idx) => (
            <li key={idx}>{renderWithCitations(item.text)}</li>
          ))}
        </ul>
      </section>

      <section className="mb-6 rounded-card border border-accent/40 bg-surface-1 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink-1">
              {t("LinkedIn 分享工具包", "LinkedIn Share Kit")}
            </h2>
            <p className="mt-0.5 text-ui-caption text-ink-2">
              {t("一键复制带数据结论的贴文并附带研报链接", "Copy this data-backed summary with canonical link for your LinkedIn post")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="rounded border border-line bg-surface-2 px-3 py-1.5 text-ui-caption font-medium text-ink-1 hover:border-accent"
            >
              {copied ? t("已复制", "Copied") : t("复制 LinkedIn 贴文", "Copy LinkedIn Post")}
            </button>
            <a
              href={linkedinShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded bg-accent px-3 py-1.5 text-ui-caption font-medium text-white hover:opacity-90"
            >
              {t("分享到 LinkedIn", "Share on LinkedIn")}
            </a>
          </div>
        </div>
        <pre className="mt-4 whitespace-pre-wrap rounded border border-line-soft bg-surface-2 p-4 font-sans text-ui-caption text-ink-1">
          {shareTextWithUrl}
        </pre>
      </section>

      {body.sections.map((sec) => (
        <section key={sec.heading} className="mb-6 rounded-card border border-line bg-surface-1 p-6">
          <h2 className="text-lg font-semibold text-ink-1">{sec.heading}</h2>
          <div className="mt-3 space-y-3 text-ui-body text-ink-2">
            {sec.paragraphs.map((p, idx) => (
              <p key={idx}>{renderWithCitations(p)}</p>
            ))}
          </div>
        </section>
      ))}

      <section className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <h2 className="text-lg font-semibold text-ink-1">{t("相关档案", "Related Dossiers")}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {extractRelatedDossiers({
            title: report.title_en,
            summary: report.summary_en,
            tags: citations.map((c) => c.title),
          }).map((d) => (
            <Link key={d.to} viewTransition to={d.to} className="chip">
              {uiLocale === "ru" ? d.labelRu : d.label}
            </Link>
          ))}
        </div>
      </section>

      <section className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <h2 className="text-lg font-semibold text-ink-1">{t("方法论与局限性", "Methodology & Limitations")}</h2>
        <p className="mt-2 text-ui-body text-ink-2">{body.methodology}</p>
        <p className="mt-2 text-ui-caption text-ink-3">{body.limitations}</p>
      </section>

      <section className="rounded-card border border-line bg-surface-1 p-6">
        <h2 className="text-lg font-semibold text-ink-1">{t("核验引文与信源", "Verified Citations & Sources")}</h2>
        <div className="mt-3 divide-y divide-line-soft">
          {citations.map((c) => (
            <div key={c.citation_key} id={`citation-${c.citation_key}`} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-ui-body font-medium text-ink-1">
                  <span className="mr-2 font-mono text-ui-caption text-accent">[{c.citation_key}]</span>
                  {c.url ? (
                    c.url.startsWith("/") ? (
                      <Link to={c.url} className="hover:underline">
                        {c.title}
                      </Link>
                    ) : /^https?:\/\//i.test(c.url) ? (
                      <a href={c.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {c.title}
                      </a>
                    ) : (
                      c.title
                    )
                  ) : (
                    c.title
                  )}
                </div>
                <span className="text-ui-caption text-ink-3">{c.source_name}</span>
              </div>
              {c.excerpt && <p className="mt-1 text-ui-caption text-ink-2">{c.excerpt}</p>}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
