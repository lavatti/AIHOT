import { type PointerEvent, useEffect, useRef } from "react";
import { Link } from "react-router";
import { IconArrowRight } from "../../components/icons";
import { zh } from "../../lib/i18n";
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

const DOT_TONES = ["bg-accent", "bg-ok", "bg-hot", "bg-amber"] as const;

const COUNTRY_CHIPS = [
  { code: "US", en: "US", ru: "США", zh: zh("美国"), to: "/countries/US" },
  { code: "GB", en: "UK", ru: "Британия", zh: zh("英国"), to: "/countries/GB" },
  { code: "EU", en: "EU", ru: "ЕС", zh: zh("欧盟"), to: "/countries/EU" },
] as const;

const TOPIC_CHIPS = [
  { key: "hiring", en: "Hiring", ru: "Найм", zh: zh("招聘"), to: "/industries" },
  { key: "layoffs", en: "Layoffs", ru: "Сокращения", zh: zh("裁员"), to: "/indices/layoff-pressure" },
  { key: "policy", en: "Policy", ru: "Регулирование", zh: zh("政策"), to: "/all?category=industry" },
  { key: "ai-skills", en: "AI Skills", ru: "AI и навыки", zh: zh("AI 技能"), to: "/indices/ai-skills-shift" },
] as const;

export function IntelligenceHero({ indices, latestReport }: Props) {
  const uiLocale = useUiLocale();
  const sectionRef = useRef<HTMLElement>(null);
  const reducedMotionRef = useRef(false);
  const shownIndices = indices.slice(0, 4);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const handlePointerMove = (e: PointerEvent<HTMLElement>) => {
    if (reducedMotionRef.current) return;
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    el.style.setProperty("--hx", `${((e.clientX - rect.left) / rect.width) * 100}%`);
    el.style.setProperty("--hy", `${((e.clientY - rect.top) / rect.height) * 100}%`);
  };

  const pick = <T,>(en: T, ru: T, zhVal: T): T =>
    uiLocale === "ru" ? ru : uiLocale === "zh" ? zhVal : en;

  const heading = pick(
    "Labour markets shift daily.\nAct on verified signals.",
    "Рынок труда меняется ежедневно.\nДействуйте по фактам.",
    zh("全球劳动力市场每日变动。\n基于核验信号决策。"),
  );

  const subtitle = pick(
    "Verified workforce intelligence from BLS, Eurostat, NBER, HR Dive & primary labour telemetry.",
    "Верифицированные сигналы рынка труда: BLS, Eurostat, NBER, HR Dive и первичная статистика.",
    zh("汇聚 BLS、Eurostat、NBER、HR Dive 及一手劳动力市场数据的核验情报。"),
  );

  const weeklyTo = latestReport
    ? `/reports/${encodeURIComponent(latestReport.slug)}`
    : "/weekly";

  return (
    <section
      ref={sectionRef}
      onPointerMove={handlePointerMove}
      aria-label={pick("LabourLens overview", "Обзор LabourLens", zh("LabourLens 概览"))}
      className="relative mb-6 overflow-hidden rounded-card border border-line bg-surface p-5 sm:p-6"
    >
      {/* Subtle theme-aware halftone dot-matrix canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45 dark:opacity-35"
        style={{
          backgroundImage: "radial-gradient(var(--line-strong) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      />

      {/* Ambient base tint inheriting admin accent tokens */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(520px circle at 85% 15%, var(--accent-softer), transparent 72%)",
        }}
      />

      {/* Interactive mouse-reactive accent spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 motion-reduce:hidden"
        style={{
          background:
            "radial-gradient(420px circle at var(--hx, 75%) var(--hy, 30%), var(--accent-soft), transparent 70%)",
        }}
      />

      {/* Main 2-column hero */}
      <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        {/* Left column: headline, sources subtitle, CTAs */}
        <div className="min-w-0 space-y-4">
          <div className="space-y-2.5">
            <h2 className="hero-gradient-title whitespace-pre-line text-balance text-ui-heading-lg font-bold leading-[1.12] tracking-[-0.025em] sm:text-ui-title-5">
              {heading}
            </h2>
            <p className="max-w-[52ch] text-ui-body-sm leading-[1.55] text-ink-3">
              {subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/reports"
              className="group inline-flex items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-ui-label font-semibold text-accent-contrast transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <span>{pick("Explore Reports", "Смотреть отчёты", zh("浏览报告"))}</span>
              <IconArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
            </Link>

            <Link
              to={weeklyTo}
              className="inline-flex items-center gap-1.5 rounded-control border border-line bg-bg/70 px-3.5 py-2 text-ui-label font-medium text-ink transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {pick("Weekly Briefing", "Еженедельная сводка", zh("每周简报"))}
            </Link>

            <Link
              to="/indices"
              className="group ml-0.5 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-ui-label font-medium text-ink-2 transition-colors hover:text-accent"
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-ok animate-pulse motion-reduce:animate-none"
              />
              <span>{pick("All indices", "Все индексы", zh("全部指数"))}</span>
            </Link>
          </div>
        </div>

        {/* Right column: 2×2 interactive index grid */}
        {shownIndices.length > 0 && (
          <div className="grid min-w-0 grid-cols-2 gap-3">
            {shownIndices.map((idx, i) => {
              const val = idx.latest?.value;
              const hasScore = typeof val === "number" && Number.isFinite(val);
              const score = hasScore ? val.toFixed(1) : "—";
              const barWidth = hasScore ? Math.max(4, Math.min(100, val)) : 0;
              const delta =
                typeof idx.latest?.delta_7d === "number" && Number.isFinite(idx.latest.delta_7d)
                  ? idx.latest.delta_7d
                  : null;
              const deltaText = delta === null ? null : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}`;
              const deltaClass =
                delta === null
                  ? "bg-bg-sunk text-ink-4"
                  : delta > 0
                    ? "bg-ok-soft text-ok-ink"
                    : delta < 0
                      ? "bg-hot-soft text-hot"
                      : "bg-bg-sunk text-ink-4";
              const toneClass = DOT_TONES[i % DOT_TONES.length];

              return (
                <Link
                  key={idx.slug}
                  to={`/indices/${encodeURIComponent(idx.slug)}`}
                  className="group flex min-w-0 flex-col justify-between gap-2.5 rounded-tile border border-line bg-bg/65 p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/60 hover:bg-bg/80"
                >
                  <div className="flex min-w-0 items-center justify-between gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${toneClass}`} />
                      <span className="truncate text-ui-label font-medium text-ink-3 transition-colors group-hover:text-ink">
                        {idx.name}
                      </span>
                    </span>
                    <IconArrowRight
                      size={13}
                      className="shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                    />
                  </div>

                  <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <span className="num text-ui-heading-lg font-bold leading-none tracking-[-0.02em] text-ink">
                      {score}
                    </span>
                    {deltaText && (
                      <span
                        className={`num inline-flex items-center rounded-full px-1.5 py-0.5 text-ui-label font-semibold leading-none ${deltaClass}`}
                      >
                        {deltaText} {pick("7d", "7д", zh("7日"))}
                      </span>
                    )}
                  </div>

                  <div className="h-[3px] w-full overflow-hidden rounded-full bg-bg-muted" aria-hidden="true">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${toneClass}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom hairline strip: region & topic jump chips */}
      <div className="relative mt-5 flex flex-wrap items-center gap-1.5 border-t border-line-soft pt-3.5">
        {COUNTRY_CHIPS.map((c) => (
          <Link
            key={c.code}
            to={c.to}
            className="rounded-full border border-line bg-bg/65 px-2.5 py-1 text-ui-label font-medium text-ink-2 transition-colors hover:border-accent/60 hover:text-accent"
          >
            {pick(c.en, c.ru, c.zh)}
          </Link>
        ))}
        <span className="mx-0.5 text-line-strong" aria-hidden="true">|</span>
        {TOPIC_CHIPS.map((chip) => (
          <Link
            key={chip.key}
            to={chip.to}
            className="rounded-full border border-line bg-bg/65 px-2.5 py-1 text-ui-label font-medium text-ink-2 transition-colors hover:border-accent/60 hover:text-accent"
          >
            {pick(chip.en, chip.ru, chip.zh)}
          </Link>
        ))}
      </div>
    </section>
  );
}
