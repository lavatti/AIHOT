import { Link } from "react-router";
import { IconArrowRight } from "../../components/icons";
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
      className="relative mb-6 overflow-hidden rounded-sheet border border-line bg-surface bg-[radial-gradient(110%_95%_at_100%_0%,var(--accent-soft),transparent_60%),radial-gradient(80%_70%_at_0%_100%,var(--accent-softer),transparent_55%)] p-4 shadow-[var(--shadow-card)] sm:p-5 lg:p-6"
    >
      {/* Top editorial masthead */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-softer px-2.5 py-1 text-ui-micro-8 font-semibold uppercase tracking-[0.08em] text-accent">
            <span className="live-dot text-accent" aria-hidden="true" />
            <span>{isRu ? "МОНИТОРИНГ РЫНКА ТРУДА" : "LIVE LABOUR INTELLIGENCE"}</span>
          </div>
          <h2 className="text-ui-heading-lg font-bold leading-[1.18] tracking-[-0.02em] text-ink sm:text-ui-title-2">
            {isRu
              ? "Сигналы мирового рынка труда"
              : "Global labour-market signals"}
          </h2>
          <p className="max-w-[60ch] text-ui-body-sm leading-[1.55] text-ink-3">
            {isRu
              ? "Оперативные индексы, страновые сводки, отрасли и отчёты с проверяемыми источниками."
              : "Live workforce indices, country briefs, sector shifts, and citation-backed reports."}
          </p>
        </div>

        <Link
          to="/indices"
          className="group inline-flex shrink-0 items-center gap-1 self-start rounded-full border border-line bg-bg/90 px-3 py-1.5 text-ui-caption font-medium text-ink-2 transition-colors hover:border-accent/60 hover:text-accent"
        >
          <span>{isRu ? "Все индексы" : "All indices"}</span>
          <IconArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>

      {/* Elevated 4-index pulse grid */}
      {shownIndices.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:gap-3">
          {shownIndices.map((idx) => {
            const val = idx.latest?.value;
            const hasScore = typeof val === "number" && Number.isFinite(val);
            const score = hasScore ? val.toFixed(1) : "—";
            const barWidth = hasScore ? Math.max(4, Math.min(100, val)) : 0;
            const delta = typeof idx.latest?.delta_7d === "number" && Number.isFinite(idx.latest.delta_7d)
              ? idx.latest.delta_7d
              : null;
            const deltaText = delta === null ? null : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}`;
            const deltaClass = delta === null
              ? "bg-bg-sunk text-ink-4"
              : delta > 0
                ? "bg-ok-soft text-ok-ink"
                : delta < 0
                  ? "bg-hot-soft text-hot"
                  : "bg-bg-sunk text-ink-4";

            return (
              <Link
                key={idx.slug}
                to={`/indices/${encodeURIComponent(idx.slug)}`}
                className="group flex min-w-0 flex-col justify-between gap-2.5 rounded-control border border-line bg-bg/85 p-3 transition-colors hover:border-accent/55 hover:bg-surface"
              >
                <span className="truncate text-ui-caption font-medium text-ink-3 transition-colors group-hover:text-ink-2">
                  {idx.name}
                </span>
                <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                  <span className="num text-ui-heading-lg-sm font-bold leading-none tracking-[-0.02em] text-ink">
                    {score}
                  </span>
                  {deltaText && (
                    <span className={`num inline-flex items-center rounded-full px-1.5 py-0.5 text-ui-caption-sm font-semibold leading-none ${deltaClass}`}>
                      {deltaText} {isRu ? "7д" : "7d"}
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-muted" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300"
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Bottom chips & featured report row */}
      <div className="mt-4 flex flex-col gap-3 border-t border-line-soft pt-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {COUNTRY_CHIPS.map((c) => (
            <Link
              key={c.code}
              to={c.to}
              className="rounded-full border border-line bg-bg/90 px-2.5 py-1 text-ui-caption font-medium text-ink-2 transition-colors hover:border-accent/60 hover:text-accent"
            >
              {c.label}
            </Link>
          ))}
          <span className="mx-0.5 text-line-strong" aria-hidden="true">|</span>
          {TOPIC_CHIPS.map((chip) => (
            <Link
              key={chip.key}
              to={chip.to}
              className="rounded-full border border-line bg-bg/90 px-2.5 py-1 text-ui-caption font-medium text-ink-2 transition-colors hover:border-accent/60 hover:text-accent"
            >
              {isRu ? chip.labelRu : chip.labelEn}
            </Link>
          ))}
        </div>

        {latestReport && (
          <Link
            to={`/reports/${encodeURIComponent(latestReport.slug)}`}
            className="group inline-flex min-w-0 max-w-full items-center gap-2 rounded-control border border-accent/30 bg-accent-softer px-3 py-2 text-ui-caption font-medium text-ink transition-colors hover:border-accent hover:bg-accent-soft lg:max-w-[380px]"
          >
            <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-ui-micro-7 font-semibold uppercase tracking-[0.04em] text-accent-contrast">
              {isRu ? "Отчёт" : "Report"}
            </span>
            <span className="min-w-0 flex-1 truncate">{latestReport.title_en}</span>
            <IconArrowRight size={13} className="shrink-0 text-accent transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
    </section>
  );
}
