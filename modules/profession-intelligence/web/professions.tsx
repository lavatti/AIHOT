import { useLoaderData, useSearchParams } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { pageMeta } from "@aihot/web/lib/seo";
import { Link } from "@aihot/web/lib/link";
import { useUiLocale } from "@aihot/web/lib/ui-locale";

interface ProfessionRow {
  slug: string;
  socCode: string;
  title: string;
  titleRu: string;
  family: string;
  description: string;
  signalCount: number;
  latest: { articleId: string; title: string; at: string } | null;
}

interface Payload {
  windowDays: number;
  scannedArticles: number;
  professions: ProfessionRow[];
}

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const raw = Number(url.searchParams.get("days") ?? 30);
  const days = raw === 7 || raw === 90 ? raw : 30;
  return loadOr404<Payload>(`/api/professions?days=${days}`, { signal: request.signal });
}

export function meta() {
  return pageMeta({
    locale: "en",
    title: "Professions & Roles (O*NET-SOC)",
    description: "Role-by-role labour-market signals mapped to official O*NET-SOC 2019 occupation codes.",
    path: "/professions",
  });
}

export default function ProfessionsPage() {
  const data = useLoaderData<typeof loader>();
  const isRu = useUiLocale() === "ru";
  const [sp, setSp] = useSearchParams();
  const activeFamily = sp.get("family") ?? "all";
  const families = ["all", ...Array.from(new Set(data.professions.map((p) => p.family)))];
  const shown = activeFamily === "all" ? data.professions : data.professions.filter((p) => p.family === activeFamily);

  const setParam = (key: string, val: string, def: string) => {
    const next = new URLSearchParams(sp);
    if (val === def) next.delete(key);
    else next.set(key, val);
    setSp(next, { preventScrollReset: true, replace: true });
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 lg:py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-ui-caption font-semibold uppercase tracking-wide text-accent">
            {isRu ? "Аналитика рынка труда · O*NET-SOC 2019" : "Intelligence · O*NET-SOC 2019"}
          </div>
          <h1 data-page-title="" className="mt-1 text-ui-title-5 font-bold text-ink lg:text-ui-heading-lg-sm">
            {isRu ? "Профессии и роли" : "Professions & Roles"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-ui-body-sm text-ink-3">
            {isRu
              ? "Живые сигналы найма, сокращений и AI-влияния по 24 ключевым ролям с кодами O*NET-SOC."
              : "Live hiring, layoff, and AI-impact signals mapped to 24 high-demand LinkedIn roles with official O*NET-SOC codes."}
          </p>
        </div>
        <div className="inline-flex rounded-control border border-line bg-bg-sunk p-0.5 text-ui-caption" role="group" aria-label="Time window">
          {([7, 30, 90] as const).map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={data.windowDays === days}
              onClick={() => setParam("days", String(days), "30")}
              className={`rounded-control px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                data.windowDays === days ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink"
              }`}
            >
              {days}d
            </button>
          ))}
        </div>
      </header>

      <div className="mb-5 flex flex-wrap gap-1.5 text-ui-caption" role="group" aria-label="Role family filter">
        {families.map((fam) => (
          <button
            key={fam}
            type="button"
            aria-pressed={activeFamily === fam}
            onClick={() => setParam("family", fam, "all")}
            className={`rounded-full border px-3 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
              activeFamily === fam
                ? "border-accent bg-accent-softer font-semibold text-accent"
                : "border-line bg-surface text-ink-3 hover:text-ink"
            }`}
          >
            {fam === "all" ? (isRu ? "Все" : "All") : fam}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => (
          <Link
            key={p.slug}
            to={`/professions/${p.slug}`}
            className="group flex flex-col justify-between rounded-card border border-line bg-surface p-4 transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-ui-caption text-ink-4">
                <span className="font-mono tabular-nums">{p.socCode}</span>
                <span className="font-mono tabular-nums font-semibold text-ink-2">
                  {p.signalCount} {isRu ? "сигн." : "signals"}
                </span>
              </div>
              <h2 className="mt-1.5 text-ui-body-sm font-semibold text-ink group-hover:text-accent">
                {isRu ? p.titleRu : p.title}
              </h2>
              <p className="mt-1 text-ui-caption text-ink-3">{p.description}</p>
            </div>
            <div className="mt-3 pt-2 text-ui-caption text-ink-4 border-t border-line-soft truncate">
              {p.latest ? p.latest.title : (isRu ? "Пока нет сигналов за период" : "No signals in window yet")}
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
