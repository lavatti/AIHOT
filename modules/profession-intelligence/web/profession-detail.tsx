import { useLoaderData } from "react-router";
import { LinkedInShareKit } from "@aihot/web/components/ui/LinkedInShareKit";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { pageMeta, siteUrl } from "@aihot/web/lib/seo";
import { Link } from "@aihot/web/lib/link";
import { useUiLocale } from "@aihot/web/lib/ui-locale";
import { SITE } from "@aihot/site";

interface DetailPayload {
  profession: {
    slug: string;
    socCode: string;
    title: string;
    titleRu: string;
    family: string;
    description: string;
  };
  windowDays: number;
  articles: Array<{
    articleId: string;
    title: string;
    summary: string | null;
    timelineAt: string;
    score: number | null;
  }>;
}

export async function loader({ params, request }: { params: { slug?: string }; request: Request }) {
  return loadOr404<DetailPayload>(`/api/professions/${encodeURIComponent(params.slug ?? "")}`, { signal: request.signal });
}

export function meta({ data }: { data?: DetailPayload }) {
  const p = data?.profession;
  return pageMeta({
    locale: "en",
    title: p ? `${p.title} (${p.socCode})` : "Profession Detail",
    description: p?.description ?? "Role-level labour-market intelligence mapped to O*NET-SOC 2019.",
    path: `/professions/${p?.slug ?? ""}`,
  });
}

export default function ProfessionDetailPage() {
  const { profession, windowDays, articles } = useLoaderData<typeof loader>();
  const isRu = useUiLocale() === "ru";

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 lg:py-8">
      <div className="mb-4">
        <Link to="/professions" className="text-ui-caption text-accent hover:underline">
          ← {isRu ? "Назад к профессиям" : "Back to Professions"}
        </Link>
      </div>

      <header className="mb-6 rounded-card border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-ui-caption text-ink-3">
          <span>{profession.family}</span>
          <span className="font-mono tabular-nums">O*NET-SOC {profession.socCode}</span>
        </div>
        <h1 data-page-title="" className="mt-1.5 text-ui-title-5 font-bold text-ink">
          {isRu ? profession.titleRu : profession.title}
        </h1>
        <p className="mt-2 text-ui-body-sm text-ink-2">{profession.description}</p>
        <LinkedInShareKit
          className="mt-4"
          title={`${profession.title} (${profession.socCode}) — Market Signals`}
          summary={`${articles.length} verified signals tracked in the last ${windowDays} days for ${profession.title}. ${profession.description}`}
          sourceName={SITE.name}
          canonicalUrl={`${siteUrl()}/professions/${profession.slug}`}
        />
      </header>

      <section className="rounded-card border border-line bg-surface p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-ui-body-sm font-semibold text-ink">
            {isRu ? `Сигналы за ${windowDays} дн.` : `Recent Signals (${windowDays}d)`}
          </h2>
          <span className="font-mono tabular-nums text-ui-caption text-ink-4">{articles.length}</span>
        </div>
        {articles.length === 0 ? (
          <p className="text-ui-body-sm text-ink-3">
            {isRu ? "За выбранный период совпадений пока нет." : "No matching public signals in this window yet."}
          </p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {articles.map((a) => (
              <li key={a.articleId} className="py-3 first:pt-0 last:pb-0">
                <Link to={`/items/${a.articleId}`} className="text-ui-body-sm font-medium text-ink hover:text-accent">
                  {a.title}
                </Link>
                {a.summary && <p className="mt-1 line-clamp-2 text-ui-caption text-ink-3">{a.summary}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
