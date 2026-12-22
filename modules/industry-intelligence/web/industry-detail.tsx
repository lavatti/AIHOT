import { useState } from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { copyText } from "@aihot/web/lib/clipboard";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { pageMeta, siteUrl } from "@aihot/web/lib/seo";

interface IndustryDossierResponse {
  publicOrigin?: string | null;
  industry: { slug: string; name: string; sector_group: string; description: string };
  articles: Array<{
    id: string;
    title: string;
    summary: string | null;
    url: string;
    score: number | null;
    timeline_at: string;
    source_name: string;
  }>;
}

export async function loader({ params }: LoaderFunctionArgs) {
  const data = await loadOr404<IndustryDossierResponse>(`/api/industries/${encodeURIComponent(params.slug ?? "")}`);
  const publicOrigin = typeof process !== "undefined" ? (process.env.SITE_URL ?? "").replace(/\/+$/, "") || null : null;
  return { ...data, publicOrigin };
}

export function meta({ data, location }: { data?: IndustryDossierResponse; location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  const slug = data?.industry.slug ?? "";
  return pageMeta({
    locale: "en",
    title: data?.industry.name ?? mt(L("行业洞察", "Industry Intelligence")),
    description: data?.industry.description ?? mt(L(
      "按行业聚合的招聘、裁员、薪酬与监管信号。",
      "Hiring, layoff, compensation, and regulatory signals grouped by industry sector.",
    )),
    path: `/industries/${slug}`,
  });
}

export default function IndustryDetailPage() {
  const t = useT();
  const { industry, articles, publicOrigin } = useLoaderData<typeof loader>();
  const [copied, setCopied] = useState(false);

  const canonicalUrl = `${publicOrigin || siteUrl()}/industries/${industry.slug}`;
  const bullets = articles.slice(0, 3).map((a) => `• ${a.title} (${a.source_name})`);
  const shareText = [
    `${industry.name} — Labour Market Snapshot`,
    "",
    `${articles.length} recent verified signals tracked on LabourLens.`,
    ...(bullets.length ? ["", ...bullets] : []),
    "",
    canonicalUrl,
    "#LabourMarket #WorkforceIntelligence #HiringTrends",
  ].join("\n");
  const linkedinShareHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(canonicalUrl)}`;

  const handleCopy = () => {
    copyText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4">
        <Link to="/industries" className="text-ui-caption text-accent hover:underline">
          ← {t("返回行业列表", "Back to Industries")}
        </Link>
      </div>

      <header className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-ui-caption text-ink-3">
          <span>{industry.sector_group}</span>
          <span className="font-mono">
            {articles.length} {t("条信号", "signals")}
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-semibold text-ink-1">{industry.name}</h1>
        <p className="mt-2 text-ui-body text-ink-2">{industry.description}</p>
        <div className="mt-4 flex flex-wrap gap-2">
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
      </header>

      <section className="rounded-card border border-line bg-surface-1 p-6">
        <h2 className="mb-4 text-lg font-semibold text-ink-1">
          {t("近期行业信号", "Recent Sector Signals")}
        </h2>
        {articles.length === 0 ? (
          <p className="text-ui-body text-ink-2">
            {t("该行业暂无已标记的公开信号。", "No tagged public signals for this industry yet.")}
          </p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {articles.map((a) => (
              <li key={a.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link to={`/items/${a.id}`} className="text-ui-body font-medium text-ink-1 hover:text-accent hover:underline">
                    {a.title}
                  </Link>
                  <span className="text-ui-caption text-ink-3">{a.source_name}</span>
                </div>
                {a.summary && <p className="mt-1 text-ui-caption text-ink-2">{a.summary}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
