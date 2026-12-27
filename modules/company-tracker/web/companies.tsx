import { useLoaderData, useSearchParams } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { pageMeta } from "@aihot/web/lib/seo";
import { Link } from "@aihot/web/lib/link";
import { useUiLocale } from "@aihot/web/lib/ui-locale";
import { useT } from "@aihot/web/lib/i18n";

interface CompanyRow {
  id: string;
  name: string;
  hiringCount: number;
  layoffCount: number;
  rtoCount: number;
  neutralCount: number;
  totalSignals: number;
  netMomentum: number;
  dominantSignal: "hiring" | "layoffs" | "rto" | "neutral";
  latestArticleId: string;
  latestTitle: string;
  latestAt: string;
}

interface SkillRow {
  id: string;
  label: string;
  labelRu: string;
  query: string;
  mentions: number;
  sharePct: number;
}

interface TrackerPayload {
  windowDays: number;
  scannedArticles: number;
  companies: CompanyRow[];
  skills: SkillRow[];
  generatedAt: string;
}

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const rawDays = Number(url.searchParams.get("days") ?? 30);
  const days = rawDays === 7 || rawDays === 90 ? rawDays : 30;
  return loadOr404<TrackerPayload>(`/api/companies?days=${days}`, { signal: request.signal });
}

export function meta() {
  return pageMeta({
    locale: "en",
    title: "Company & Skills Tracker",
    description: "Deterministic Hiring, Layoffs, and RTO leaderboard across major employers, plus surging workforce skills.",
    path: "/companies",
  });
}

export default function CompaniesPage() {
  const data = useLoaderData<typeof loader>();
  const uiLocale = useUiLocale();
  const t = useT();
  const [sp, setSp] = useSearchParams();
  const tab: "companies" | "skills" = sp.get("tab") === "skills" ? "skills" : "companies";
  const rawSignal = sp.get("signal");
  const signalFilter: "all" | "hiring" | "layoffs" | "rto" =
    rawSignal === "hiring" || rawSignal === "layoffs" || rawSignal === "rto" ? rawSignal : "all";

  const setParam = (key: string, value: string, defaultVal: string) => {
    const next = new URLSearchParams(sp);
    if (value === defaultVal) next.delete(key);
    else next.set(key, value);
    setSp(next, { preventScrollReset: true, replace: true });
  };

  const isRu = uiLocale === "ru";

  const copy = {
    eyebrow: isRu ? "Аналитика рынка труда" : t("市场洞察", "Intelligence"),
    title: isRu ? "Компании и навыки" : t("企业招聘与技能追踪", "Company & Skills Tracker"),
    subtitle: isRu
      ? "Живой рейтинг: кто нанимает, кто сокращает и кто возвращает в офис (RTO), плюс растущие навыки."
      : t(
          "追踪大厂招聘、裁员、返岗政策（RTO）及热门技能趋势。",
          "Track who is hiring, laying off, or enforcing RTO across major employers — plus surging workforce skills.",
        ),
    companiesTab: isRu ? "Компании" : t("企业榜单", "Companies"),
    skillsTab: isRu ? "Навыки и темы" : t("技能趋势", "Skills & Themes"),
    scanned: isRu
      ? `Проанализировано ${data.scannedArticles} сигналов за ${data.windowDays} дн.`
      : t(
          `近 ${data.windowDays} 天共分析 ${data.scannedArticles} 条信号`,
          `${data.scannedArticles} public signals scanned (${data.windowDays}d)`,
        ),
    emptyCompanies: isRu
      ? "За выбранный период пока нет упоминаний отслеживаемых компаний."
      : t("当前时间窗口内暂无企业信号。", "No tracked company mentions in this window yet."),
    emptySkills: isRu
      ? "За выбранный период пока нет совпадений по навыкам."
      : t("当前时间窗口内暂无技能信号。", "No tracked skill mentions in this window yet."),
  };

  const filteredCompanies =
    signalFilter === "all"
      ? data.companies
      : data.companies.filter((c) => {
          if (signalFilter === "hiring") return c.hiringCount > 0;
          if (signalFilter === "layoffs") return c.layoffCount > 0;
          return c.rtoCount > 0;
        });

  const maxSkillMentions = Math.max(1, ...data.skills.map((s) => s.mentions));

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 lg:py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-ui-caption font-semibold uppercase tracking-wide text-accent">{copy.eyebrow}</div>
          <h1 data-page-title="" className="mt-1 text-ui-title-5 font-bold text-ink lg:text-ui-heading-lg-sm">{copy.title}</h1>
          <p className="mt-1.5 max-w-2xl text-ui-body-sm text-ink-3">{copy.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </header>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="inline-flex rounded-control border border-line bg-bg-sunk p-0.5 text-ui-label" role="tablist">
          <button
            id="tab-companies"
            type="button"
            role="tab"
            aria-selected={tab === "companies"}
            aria-controls="panel-companies"
            onClick={() => setParam("tab", "companies", "companies")}
            className={`rounded-control px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
              tab === "companies" ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink"
            }`}
          >
            {copy.companiesTab} (<span className="tabular-nums">{data.companies.length}</span>)
          </button>
          <button
            id="tab-skills"
            type="button"
            role="tab"
            aria-selected={tab === "skills"}
            aria-controls="panel-skills"
            onClick={() => setParam("tab", "skills", "companies")}
            className={`rounded-control px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
              tab === "skills" ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink"
            }`}
          >
            {copy.skillsTab} (<span className="tabular-nums">{data.skills.length}</span>)
          </button>
        </div>
        <span className="text-ui-caption text-ink-4 tabular-nums">{copy.scanned}</span>
      </div>

      {tab === "companies" ? (
        <section id="panel-companies" role="tabpanel" aria-labelledby="tab-companies">
          <div className="mb-4 flex flex-wrap gap-1.5 text-ui-caption" role="group" aria-label="Signal filter">
            {([
              { id: "all", label: isRu ? "Все" : t("全部", "All") },
              { id: "hiring", label: isRu ? "Найм" : t("招聘", "Hiring") },
              { id: "layoffs", label: isRu ? "Сокращения" : t("裁员", "Layoffs") },
              { id: "rto", label: "RTO" },
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={signalFilter === f.id}
                onClick={() => setParam("signal", f.id, "all")}
                className={`rounded-full border px-3 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  signalFilter === f.id
                    ? "border-accent bg-accent-softer font-semibold text-accent"
                    : "border-line bg-surface text-ink-3 hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredCompanies.length === 0 ? (
            <div className="rounded-card border border-line bg-surface p-8 text-center text-ui-body-sm text-ink-3">
              {copy.emptyCompanies}
            </div>
          ) : (
            <div className="overflow-hidden rounded-card border border-line bg-surface">
              <ul className="divide-y divide-line-soft">
                {filteredCompanies.map((c, idx) => (
                  <li key={c.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mono mt-0.5 w-6 shrink-0 text-ui-caption font-semibold text-ink-4">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/all?q=${encodeURIComponent(c.name.split(" / ")[0]!)}`}
                            className="text-ui-body-sm font-semibold text-ink hover:text-accent"
                          >
                            {c.name}
                          </Link>
                          <span className="mono text-ui-caption text-ink-4">{c.totalSignals} signals</span>
                        </div>
                        <Link
                          to={`/items/${c.latestArticleId}`}
                          className="mt-0.5 block truncate text-ui-caption text-ink-3 hover:text-accent"
                        >
                          {c.latestTitle}
                        </Link>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-9 text-ui-caption sm:pl-0">
                      {c.hiringCount > 0 && (
                        <span className="rounded-full border border-ok/35 bg-ok/10 px-2 py-0.5 font-medium text-ok">
                          ↑ {c.hiringCount} {isRu ? "найм" : "hiring"}
                        </span>
                      )}
                      {c.layoffCount > 0 && (
                        <span className="rounded-full border border-hot/35 bg-hot/10 px-2 py-0.5 font-medium text-hot">
                          ↓ {c.layoffCount} {isRu ? "сокр." : "layoffs"}
                        </span>
                      )}
                      {c.rtoCount > 0 && (
                        <span className="rounded-full border border-accent/35 bg-accent-softer px-2 py-0.5 font-medium text-accent">
                          {c.rtoCount} RTO
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        <section id="panel-skills" role="tabpanel" aria-labelledby="tab-skills">
          {data.skills.length === 0 ? (
            <div className="rounded-card border border-line bg-surface p-8 text-center text-ui-body-sm text-ink-3">
              {copy.emptySkills}
            </div>
          ) : (
            <div className="space-y-2.5 rounded-card border border-line bg-surface p-4 sm:p-5">
              {data.skills.map((s, idx) => (
                <Link
                  key={s.id}
                  to={`/all?q=${encodeURIComponent(s.query)}`}
                  className="block rounded-control border border-line-soft bg-bg p-3 transition-colors hover:border-accent/50"
                >
                  <div className="flex items-center justify-between gap-3 text-ui-body-sm">
                    <span className="font-medium text-ink">
                      <span className="mono mr-2 text-ui-caption text-ink-4">{String(idx + 1).padStart(2, "0")}</span>
                      {isRu ? s.labelRu : s.label}
                    </span>
                    <span className="mono shrink-0 text-ui-caption text-ink-3">
                      {s.mentions} ({s.sharePct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-bg-sunk">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${Math.max(4, Math.round((s.mentions / maxSkillMentions) * 100))}%` }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
