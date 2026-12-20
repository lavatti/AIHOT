import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";

interface CountryDossierResponse {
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
  return loadOr404<CountryDossierResponse>(`/api/countries/${encodeURIComponent(params.code ?? "")}`);
}

export function meta({ data }: { data?: CountryDossierResponse }) {
  const code = data?.country.code ?? "";
  return pageMeta({
    locale: "en",
    title: data?.country.name ?? "Country Intelligence",
    description: data?.country.region ? `${data.country.name} (${data.country.region}) labour-market signals.` : "Country labour-market intelligence.",
    path: `/countries/${code}`,
  });
}

export default function CountryDetailPage() {
  const t = useT();
  const { country, articles } = useLoaderData<typeof loader>();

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
              to={`/item/${a.article_id}`}
              className="block rounded-card border border-line bg-surface-1 p-4 transition hover:border-accent/50"
            >
              <div className="flex items-center justify-between gap-3 text-ui-caption text-ink-3">
                <span className="font-mono">{a.timeline_at.slice(0, 10)}</span>
                {a.score !== null ? <span>Score {a.score}</span> : null}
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
