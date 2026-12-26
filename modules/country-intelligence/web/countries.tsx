import { useLoaderData } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";

interface CountriesResponse {
  countries: Array<{ code: string; name: string; region: string; currency: string; article_count: number }>;
}

export async function loader() {
  return loadOr404<CountriesResponse>("/api/countries");
}

export function meta({ location }: { location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  return pageMeta({
    locale: "en",
    title: mt(L("国家洞察", "Country Intelligence")),
    description: mt(L(
      "按国家与地区聚合的招聘、薪酬、政策与裁员信号。",
      "Hiring, compensation, labour policy, and layoff signals grouped by country and region.",
    )),
    path: "/countries",
  });
}

export default function CountriesPage() {
  const t = useT();
  const { countries } = useLoaderData<typeof loader>();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-8">
        <p className="text-ui-caption uppercase tracking-wider text-accent">{t("市场洞察", "Intelligence")}</p>
        <h1 className="mt-1 text-2xl font-semibold text-ink-1">{t("国家劳动力洞察", "Country Labour Intelligence")}</h1>
        <p className="mt-2 text-ui-body text-ink-2">
          {t("按国家与地区聚合的招聘、薪酬、政策与裁员信号。", "Hiring, compensation, labour policy, and layoff signals grouped by country and region.")}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {countries.map((c) => (
          <Link
            key={c.code}
            to={`/countries/${c.code}`}
            className="group rounded-card border border-line bg-surface-1 p-5 transition hover:border-accent/50 hover:bg-surface-2"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-accent">{c.code}</span>
              <span className="text-ui-caption text-ink-3">{c.currency}</span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-ink-1 group-hover:text-accent">{c.name}</h2>
            <div className="mt-3 flex items-center justify-between text-ui-caption text-ink-3">
              <span>{c.region}</span>
              <span className="font-mono font-medium text-ink-2">{c.article_count} {t("条信号", "signals")}</span>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
