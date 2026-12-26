import { useState } from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { copyText } from "@aihot/web/lib/clipboard";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { pageMeta, siteUrl } from "@aihot/web/lib/seo";

interface CountryDossierResponse {
  publicOrigin?: string | null;
  country: { code: string; name: string; region: string; currency: string };
  articles: Array<{
    article_id: string;
    title: string;
    summary: string | null;
    category: string | null;
    score: number | null;
    timeline_at: string;
    confidence: string;
  }>;
}

export async function loader({ params }: LoaderFunctionArgs) {
  const data = await loadOr404<CountryDossierResponse>(`/api/countries/${encodeURIComponent(params.code ?? "")}`);
  const publicOrigin = typeof process !== "undefined" ? (process.env.SITE_URL ?? "").replace(/\/+$/, "") || null : null;
  return { ...data, publicOrigin };
}

export function meta({ data, location }: { data?: CountryDossierResponse; location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  const code = data?.country.code ?? "";
  return pageMeta({
    locale: "en",
    title: data?.country.name ?? mt(L("国家洞察", "Country Intelligence")),
    description: data?.country.region
      ? `${data.country.name} (${data.country.region})`
      : mt(L("按国家与地区聚合的招聘、薪酬、政策与裁员信号。", "Hiring, compensation, labour policy, and layoff signals grouped by country and region.")),
    path: `/countries/${code}`,
  });
}

export default function CountryDetailPage() {
  const t = useT();
  const { country, articles, publicOrigin } = useLoaderData<typeof loader>();
  const [copied, setCopied] = useState(false);

  const canonicalUrl = `${publicOrigin || siteUrl()}/countries/${country.code}`;
  const bullets = articles.slice(0, 3).map((a) => `• ${a.title}`);
  const shareText = [
    `${country.name} (${country.code}) — Labour Market Brief`,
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
        <Link to="/countries" className="text-ui-caption text-accent hover:underline">
          ← {t("返回国家目录", "Back to Countries")}
        </Link>
      </div>
      <header className="mb-6 rounded-card border border-line bg-surface-1 p-6">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-semibold text-ink-1">{country.name}</h1>
          <span className="font-mono text-sm font-semibold text-accent">{country.code} · {country.currency}</span>
        </div>
        <p className="mt-1 text-ui-caption text-ink-3">{country.region}</p>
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

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink-1">{t("近期国家信号", "Recent Country Signals")}</h2>
        {articles.length === 0 ? (
          <p className="rounded-card border border-line bg-surface-1 p-5 text-ui-caption text-ink-3">
            {t("该国家/地区暂无已归类信号。", "No tagged publications for this country yet.")}
          </p>
        ) : (
          articles.map((a) => (
            <Link
              key={a.article_id}
              to={`/items/${a.article_id}`}
              className="block rounded-card border border-line bg-surface-1 p-4 transition hover:border-accent/50"
            >
              <div className="flex items-center justify-between gap-3 text-ui-caption text-ink-3">
                <span className="font-mono">{a.timeline_at.slice(0, 10)}</span>
                {a.score !== null ? <span>{t("评分", "Score")} {a.score}</span> : null}
              </div>
              <h3 className="mt-1 font-medium text-ink-1">{a.title}</h3>
              {a.summary ? <p className="mt-1 text-ui-caption text-ink-2">{a.summary}</p> : null}
            </Link>
          ))
        )}
      </section>
    </main>
  );
}
