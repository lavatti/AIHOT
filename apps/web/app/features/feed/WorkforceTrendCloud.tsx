// Deterministic, zero-LLM Workforce Trend Cloud (BioInfoSoul pattern).
// Groups labour-market topics into 4 switchable tabs (Skills & AI, Roles, Companies, Policy)
// with discrete font-weight/size tiers and click-to-filter navigation to /all?q=...
import { useState } from "react";
import { Link } from "../../lib/link";
import { useT } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale";

type CloudTab = "skills" | "roles" | "companies" | "policy";

type TrendTerm = { label: string; labelRu: string; weight: 1 | 2 | 3 | 4; query: string };

const TREND_DATA: Record<CloudTab, readonly TrendTerm[]> = {
  skills: [
    { label: "AI in HR", labelRu: "AI в HR", weight: 4, query: "AI" },
    { label: "Reskilling", labelRu: "Переобучение", weight: 3, query: "reskilling" },
    { label: "Prompt Engineering", labelRu: "Промпт-инжиниринг", weight: 2, query: "prompt" },
    { label: "Automation", labelRu: "Автоматизация", weight: 3, query: "automation" },
    { label: "Data Literacy", labelRu: "Работа с данными", weight: 2, query: "data" },
    { label: "Workforce Analytics", labelRu: "HR-аналитика", weight: 2, query: "analytics" },
    { label: "Cybersecurity", labelRu: "Кибербезопасность", weight: 1, query: "cybersecurity" },
    { label: "Upskilling", labelRu: "Повышение навыков", weight: 2, query: "upskilling" },
  ],
  roles: [
    { label: "Software Engineers", labelRu: "Разработчики", weight: 4, query: "engineer" },
    { label: "Recruiters", labelRu: "Рекрутеры", weight: 3, query: "recruiting" },
    { label: "HR Leaders", labelRu: "HR-директора", weight: 3, query: "HR" },
    { label: "Product Managers", labelRu: "Продакт-менеджеры", weight: 2, query: "product manager" },
    { label: "Entry-Level Roles", labelRu: "Junior-позиции", weight: 3, query: "entry-level" },
    { label: "Sales & GTM", labelRu: "Продажи и GTM", weight: 2, query: "sales" },
    { label: "Healthcare Staff", labelRu: "Медперсонал", weight: 2, query: "healthcare" },
    { label: "Frontline Workers", labelRu: "Линейный персонал", weight: 1, query: "frontline" },
  ],
  companies: [
    { label: "LinkedIn", labelRu: "LinkedIn", weight: 4, query: "LinkedIn" },
    { label: "Indeed", labelRu: "Indeed", weight: 3, query: "Indeed" },
    { label: "Amazon", labelRu: "Amazon", weight: 3, query: "Amazon" },
    { label: "Microsoft", labelRu: "Microsoft", weight: 3, query: "Microsoft" },
    { label: "Google", labelRu: "Google", weight: 3, query: "Google" },
    { label: "Meta", labelRu: "Meta", weight: 2, query: "Meta" },
    { label: "OpenAI", labelRu: "OpenAI", weight: 2, query: "OpenAI" },
    { label: "Workday", labelRu: "Workday", weight: 2, query: "Workday" },
  ],
  policy: [
    { label: "Pay Transparency", labelRu: "Прозрачность зарплат", weight: 4, query: "pay transparency" },
    { label: "RTO Mandates", labelRu: "Возврат в офис (RTO)", weight: 4, query: "RTO" },
    { label: "Layoffs", labelRu: "Сокращения", weight: 4, query: "layoffs" },
    { label: "Unions", labelRu: "Профсоюзы", weight: 2, query: "union" },
    { label: "Gig Economy", labelRu: "Гиг-экономика", weight: 2, query: "gig economy" },
    { label: "Remote Work", labelRu: "Удалёнка", weight: 3, query: "remote" },
    { label: "AI Hiring Law", labelRu: "Законы об AI-найме", weight: 2, query: "AI hiring" },
    { label: "Minimum Wage", labelRu: "Минимальная зарплата", weight: 2, query: "wage" },
  ],
};

const WEIGHT_CLASS: Record<1 | 2 | 3 | 4, string> = {
  1: "text-ui-caption font-normal text-ink-3 border-line-soft",
  2: "text-ui-caption font-medium text-ink-2 border-line",
  3: "text-ui-body-sm font-semibold text-ink border-line-strong",
  4: "text-ui-body-sm font-bold text-accent border-accent/40 bg-accent-softer",
};

export function WorkforceTrendCloud({ className = "" }: { className?: string }) {
  const t = useT();
  const uiLocale = useUiLocale();
  const [tab, setTab] = useState<CloudTab>("skills");

  const tabs: ReadonlyArray<{ id: CloudTab; label: string }> = [
    { id: "skills", label: uiLocale === "ru" ? "Навыки и AI" : t("技能与 AI", "Skills & AI") },
    { id: "roles", label: uiLocale === "ru" ? "Роли" : t("职业与岗位", "Roles") },
    { id: "companies", label: uiLocale === "ru" ? "Компании" : t("企业", "Companies") },
    { id: "policy", label: uiLocale === "ru" ? "Политика" : t("政策与趋势", "Policy") },
  ];

  const terms = TREND_DATA[tab];

  return (
    <section
      data-testid="workforce-trend-cloud"
      className={`rounded-card border border-line bg-surface p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-ui-body-sm font-semibold text-ink">
            {uiLocale === "ru" ? "Облако трендов рынка труда" : t("劳动力市场热词云", "Workforce Trend Cloud")}
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">
            {uiLocale === "ru"
              ? "Нажмите на тему, чтобы отфильтровать ленту новостей."
              : t("点击关键词筛选相关动态。", "Click any term to filter live news signals.")}
          </p>
        </div>
        <div
          className="inline-flex flex-wrap rounded-control border border-line bg-bg-sunk p-0.5 text-ui-caption"
          role="tablist"
          aria-label="Trend cloud categories"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-control px-2.5 py-1 transition-colors ${
                tab === item.id ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {terms.map((term) => (
          <Link
            key={term.query}
            to={`/all?q=${encodeURIComponent(term.query)}`}
            className={`inline-flex items-center rounded-full border bg-bg px-3 py-1 transition-colors hover:border-accent hover:text-accent touch:min-h-10 ${WEIGHT_CLASS[term.weight]}`}
          >
            #{uiLocale === "ru" ? term.labelRu : term.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
