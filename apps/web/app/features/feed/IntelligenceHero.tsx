import { Link } from "react-router";
import { useUiLocale } from "../../lib/ui-locale";

export interface HomeIndexItem {
  slug: string;
  name: string;
  latest?: {
    value?: number | null;
    delta_7d?: number | null;
  } | null;
}

export interface HomeReportItem {
  slug: string;
  title_en: string;
  period_start?: string;
  period_end?: string;
  citation_count?: number;
}

interface Props {
  indices: HomeIndexItem[];
  latestReport: HomeReportItem | null;
}

const COUNTRY_CHIPS = [
  { code: "US", label: "US", to: "/countries/US" },
  { code: "GB", label: "UK", to: "/countries/GB" },
  { code: "EU", label: "EU", to: "/countries/EU" },
] as const;

const TOPIC_CHIPS = [
  { key: "hiring", labelEn: "Hiring", labelRu: "Найм", to: "/industries" },
  { key: "layoffs", labelEn: "Layoffs", labelRu: "Сокращения", to: "/indices/layoff-pressure" },
  { key: "policy", labelEn: "Policy", labelRu: "Регулирование", to: "/all?category=policy" },
  { key: "ai-skills", labelEn: "AI Skills", labelRu: "AI и навыки", to: "/indices/ai-skills-shift" },
] as const;

export function IntelligenceHero({ indices, latestReport }: Props) {
  const isRu = useUiLocale() === "ru";
  const shownIndices = indices.slice(0, 4);

  return (
    <section
      aria-label={isRu ? "Обзор LabourLens" : "LabourLens overview"}
      className="mb-6 space-y-4 rounded-card border border-line bg-bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ui-body font-medium text-ink">
          {isRu
            ? "Сигналы мирового рынка труда: индексы, страны, отрасли и проверенные отчёты."
            : "Global labour-market intelligence: live indices, country briefs, and citation-backed reports."}
        </p>
        <Link
          to="/indices"
          className="text-ui-caption font-medium text-accent hover:underline"
        >
          {isRu ? "Все индексы →" : "All indices →"}
        </Link>
      </div>

      {shownIndices.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {shownIndices.map((idx) => {
            const val = idx.latest?.value;
            const score = typeof val === "number" ? val.toFixed(1) : "—";
            const delta = typeof idx.latest?.delta_7d === "number" ? idx.latest.delta_7d : null;
            const deltaText = delta === null ? null : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)} 7d`;
            const deltaTone = delta === null ? "text-ink-4" : delta > 0 ? "text-ok" : delta < 0 ? "text-hot" : "text-ink-4";
            return (
              <Link
                key={idx.slug}
                to={`/indices/${encodeURIComponent(idx.slug)}`}
                className="flex flex-col gap-1 rounded-control border border-line bg-bg px-3 py-2.5 transition-colors hover:border-accent/60"
              >
                <span className="truncate text-ui-caption text-ink-3">{idx.name}</span>
                <div className="flex items-baseline gap-2">
                  <span className="num text-ui-heading-sm font-semibold text-ink">{score}</span>
                  {deltaText && <span className={`num text-ui-caption ${deltaTone}`}>{deltaText}</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {COUNTRY_CHIPS.map((c) => (
            <Link
              key={c.code}
              to={c.to}
              className="rounded-full border border-line bg-bg px-2.5 py-1 text-ui-caption font-medium text-ink-2 transition-colors hover:border-accent hover:text-accent"
            >
              {c.label}
            </Link>
          ))}
          <span className="mx-0.5 text-line" aria-hidden="true">|</span>
          {TOPIC_CHIPS.map((chip) => (
            <Link
              key={chip.key}
              to={chip.to}
              className="rounded-full border border-line bg-bg px-2.5 py-1 text-ui-caption font-medium text-ink-2 transition-colors hover:border-accent hover:text-accent"
            >
              {isRu ? chip.labelRu : chip.labelEn}
            </Link>
          ))}
        </div>

        {latestReport && (
          <Link
            to={`/reports/${encodeURIComponent(latestReport.slug)}`}
            className="inline-flex min-w-0 items-center gap-2 rounded-control border border-accent/30 bg-bg px-3 py-1.5 text-ui-caption font-medium text-ink transition-colors hover:border-accent"
          >
            <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-ui-micro-7 font-semibold text-white">
              {isRu ? "Отчёт" : "Report"}
            </span>
            <span className="truncate">{latestReport.title_en}</span>
          </Link>
        )}
      </div>
    </section>
  );
}
