import { sql } from "@aihot/backend/db";

export type CompanySignalKind = "hiring" | "layoffs" | "rto" | "neutral";

export interface TrackedEntityDef {
  id: string;
  name: string;
  pattern: RegExp;
}

export const TRACKED_COMPANIES: readonly TrackedEntityDef[] = [
  { id: "amazon", name: "Amazon", pattern: /\b(amazon|aws)\b/i },
  { id: "google", name: "Google / Alphabet", pattern: /\b(google|alphabet)\b/i },
  { id: "microsoft", name: "Microsoft", pattern: /\bmicrosoft\b/i },
  { id: "meta", name: "Meta", pattern: /\bmeta\b/i },
  { id: "apple", name: "Apple", pattern: /\bapple\b/i },
  { id: "nvidia", name: "Nvidia", pattern: /\bnvidia\b/i },
  { id: "openai", name: "OpenAI", pattern: /\bopenai\b/i },
  { id: "anthropic", name: "Anthropic", pattern: /\banthropic\b/i },
  { id: "oracle", name: "Oracle", pattern: /\boracle\b/i },
  { id: "salesforce", name: "Salesforce", pattern: /\bsalesforce\b/i },
  { id: "ibm", name: "IBM", pattern: /\bibm\b/i },
  { id: "intel", name: "Intel", pattern: /\bintel\b/i },
  { id: "workday", name: "Workday", pattern: /\bworkday\b/i },
  { id: "linkedin", name: "LinkedIn", pattern: /\blinkedin\b/i },
  { id: "indeed", name: "Indeed", pattern: /\bindeed\b/i },
  { id: "jpmorgan", name: "JPMorgan", pattern: /\b(jpmorgan|jp morgan)\b/i },
  { id: "goldman", name: "Goldman Sachs", pattern: /\bgoldman\b/i },
  { id: "deloitte", name: "Deloitte", pattern: /\bdeloitte\b/i },
  { id: "accenture", name: "Accenture", pattern: /\baccenture\b/i },
  { id: "walmart", name: "Walmart", pattern: /\bwalmart\b/i },
  { id: "cisco", name: "Cisco", pattern: /\bcisco\b/i },
  { id: "adobe", name: "Adobe", pattern: /\badobe\b/i },
  { id: "sap", name: "SAP", pattern: /\bsap\b/i },
  { id: "dell", name: "Dell", pattern: /\bdell\b/i },
  { id: "hp", name: "HP", pattern: /\b(hp inc|hewlett[- ]packard)\b/i },
  { id: "tesla", name: "Tesla", pattern: /\btesla\b/i },
  { id: "boeing", name: "Boeing", pattern: /\bboeing\b/i },
  { id: "airbus", name: "Airbus", pattern: /\bairbus\b/i },
  { id: "citigroup", name: "Citigroup", pattern: /\b(citigroup|citibank)\b/i },
  { id: "morgan-stanley", name: "Morgan Stanley", pattern: /\bmorgan stanley\b/i },
  { id: "ubs", name: "UBS", pattern: /\bubs\b/i },
  { id: "hsbc", name: "HSBC", pattern: /\bhsbc\b/i },
  { id: "barclays", name: "Barclays", pattern: /\bbarclays\b/i },
  { id: "pwc", name: "PwC", pattern: /\bpwc\b/i },
  { id: "kpmg", name: "KPMG", pattern: /\bkpmg\b/i },
  { id: "ey", name: "EY", pattern: /\b(ernst & young|\bey\b)\b/i },
  { id: "mckinsey", name: "McKinsey", pattern: /\bmckinsey\b/i },
  { id: "bcg", name: "BCG", pattern: /\b(boston consulting|\bbcg\b)\b/i },
  { id: "bain", name: "Bain & Company", pattern: /\bbain & company\b/i },
  { id: "pfizer", name: "Pfizer", pattern: /\bpfizer\b/i },
  { id: "jnj", name: "Johnson & Johnson", pattern: /\bjohnson & johnson\b/i },
  { id: "unitedhealth", name: "UnitedHealth", pattern: /\bunitedhealth\b/i },
  { id: "siemens", name: "Siemens", pattern: /\bsiemens\b/i },
  { id: "bosch", name: "Bosch", pattern: /\bbosch\b/i },
  { id: "shell", name: "Shell", pattern: /\bshell\b/i },
  { id: "bp", name: "BP", pattern: /\bbp\b/i },
  { id: "target", name: "Target", pattern: /\btarget corp/i },
  { id: "starbucks", name: "Starbucks", pattern: /\bstarbucks\b/i },
  { id: "nike", name: "Nike", pattern: /\bnike\b/i },
  { id: "uber", name: "Uber", pattern: /\buber\b/i },
];

export const TRACKED_SKILLS: readonly { id: string; label: string; labelRu: string; query: string; pattern: RegExp }[] = [
  { id: "ai-hr", label: "AI in HR & Hiring", labelRu: "AI в HR и найме", query: "AI hiring", pattern: /\b(ai hiring|ai in hr|recruitment ai|automated hiring|genai|generative ai)\b/i },
  { id: "automation", label: "Automation & Agents", labelRu: "Автоматизация и агенты", query: "automation", pattern: /\b(automation|automating|ai agent|copilot|agentic)\b/i },
  { id: "reskilling", label: "Reskilling & Upskilling", labelRu: "Переобучение и навыки", query: "reskilling", pattern: /\b(reskill|upskill|retrain|learning|skills gap)\b/i },
  { id: "pay-transparency", label: "Pay Transparency", labelRu: "Прозрачность зарплат", query: "pay transparency", pattern: /\b(pay transparency|salary band|wage growth|compensation|equal pay)\b/i },
  { id: "remote-hybrid", label: "Remote & Hybrid", labelRu: "Удалёнка и гибрид", query: "remote work", pattern: /\b(remote work|hybrid work|work from home|flexible work|distributed team)\b/i },
  { id: "rto", label: "Return to Office (RTO)", labelRu: "Возврат в офис (RTO)", query: "RTO", pattern: /\b(return[- ]to[- ]office|rto|in[- ]office mandate|five days in office)\b/i },
  { id: "data-analytics", label: "Workforce Analytics", labelRu: "HR-аналитика и данные", query: "analytics", pattern: /\b(analytics|data science|people analytics|metrics|dashboard)\b/i },
  { id: "compliance", label: "Employment Law & Compliance", labelRu: "Трудовое право", query: "compliance", pattern: /\b(compliance|directive|regulation|legislation|dismissal|tribunal|union)\b/i },
  { id: "cybersecurity", label: "Cybersecurity Talent", labelRu: "Кибербезопасность", query: "cybersecurity", pattern: /\b(cybersecurity|infosec|security engineer)\b/i },
  { id: "talent-acq", label: "Recruiting & Sourcing", labelRu: "Рекрутинг и сорсинг", query: "recruiting", pattern: /\b(recruit|sourcing|talent acquisition|candidate|applicant|job posting)\b/i },
];

export function classifyCompanySignal(text: string): CompanySignalKind {
  const s = text.toLowerCase();
  if (/\b(layoffs?|laid off|job cuts?|cut(?:ting|s)?\s+(?:\d+|jobs?|roles?|staff|workers?|employees?|headcount)|redundanc\w*|dismiss\w*|workforce reduction|downsiz\w*|restructur\w*|eliminat(?:e|ed|es|ing)\s+(?:\d+|jobs?|roles?|positions?)|freeze(?:s|d)?\s+hiring|hiring freeze|furlough\w*|severance|attrition|shrink(?:s|ing)?\s+(?:staff|team|workforce|headcount))\b/.test(s)) {
    return "layoffs";
  }
  if (/\b(return[- ]to[- ]office|\brto\b|in[- ]office\s+(?:mandate|policy|days?|requirement)|back to the office|office attendance|on[- ]site\s+(?:mandate|requirement)|five days a week|three days a week|hybrid mandate)\b/.test(s)) {
    return "rto";
  }
  if (/\b(hir(?:e|es|ing)|recruit\w*|new roles?|open positions?|job openings?|expanding (?:team|staff|workforce)|headcount growth|talent push|adding\s+\d+|boost(?:s|ing)?\s+(?:hiring|staff|headcount)|job postings?|vacanc(?:y|ies)|create(?:s|d)?\s+\d+\s+jobs?|staffing up|talent pipeline|onboarding|career fairs?|apprenticeships?)\b/.test(s)) {
    return "hiring";
  }
  return "neutral";
}

export interface CompanyLeaderboardRow {
  id: string;
  name: string;
  hiringCount: number;
  layoffCount: number;
  rtoCount: number;
  neutralCount: number;
  totalSignals: number;
  netMomentum: number;
  dominantSignal: CompanySignalKind;
  latestArticleId: string;
  latestTitle: string;
  latestAt: string;
}

export interface SkillLeaderboardRow {
  id: string;
  label: string;
  labelRu: string;
  query: string;
  mentions: number;
  sharePct: number;
}

export interface TrackerPublicationRow {
  article_id: string;
  title: string;
  summary: string | null;
  tags: string[] | null;
  timeline_at: string;
}

export function aggregateLeaderboards(
  rows: readonly TrackerPublicationRow[],
): { companies: CompanyLeaderboardRow[]; skills: SkillLeaderboardRow[] } {
  const companyMap = new Map<string, CompanyLeaderboardRow>();
  const skillCounts = new Map<string, number>();

  for (const row of rows) {
    const hay = `${row.title}\n${row.summary ?? ""}\n${(row.tags ?? []).join(" ")}`;
    const signal = classifyCompanySignal(hay);

    for (const def of TRACKED_COMPANIES) {
      if (!def.pattern.test(hay)) continue;
      let entry = companyMap.get(def.id);
      if (!entry) {
        entry = {
          id: def.id,
          name: def.name,
          hiringCount: 0,
          layoffCount: 0,
          rtoCount: 0,
          neutralCount: 0,
          totalSignals: 0,
          netMomentum: 0,
          dominantSignal: "neutral",
          latestArticleId: row.article_id,
          latestTitle: row.title,
          latestAt: row.timeline_at,
        };
        companyMap.set(def.id, entry);
      }
      if (signal === "hiring") entry.hiringCount += 1;
      else if (signal === "layoffs") entry.layoffCount += 1;
      else if (signal === "rto") entry.rtoCount += 1;
      else entry.neutralCount += 1;
      entry.totalSignals += 1;
      entry.netMomentum = entry.hiringCount - entry.layoffCount;
    }

    for (const skill of TRACKED_SKILLS) {
      if (skill.pattern.test(hay)) {
        skillCounts.set(skill.id, (skillCounts.get(skill.id) ?? 0) + 1);
      }
    }
  }

  const companies = [...companyMap.values()].map((c) => {
    const dominant: CompanySignalKind =
      c.layoffCount > c.hiringCount && c.layoffCount >= c.rtoCount
        ? "layoffs"
        : c.rtoCount > c.hiringCount && c.rtoCount > c.layoffCount
          ? "rto"
          : c.hiringCount > 0
            ? "hiring"
            : "neutral";
    return { ...c, dominantSignal: dominant };
  }).sort((a, b) => b.totalSignals - a.totalSignals || b.netMomentum - a.netMomentum || a.name.localeCompare(b.name));

  const totalArticles = Math.max(1, rows.length);
  const skills: SkillLeaderboardRow[] = TRACKED_SKILLS
    .map((s) => {
      const mentions = skillCounts.get(s.id) ?? 0;
      return {
        id: s.id,
        label: s.label,
        labelRu: s.labelRu,
        query: s.query,
        mentions,
        sharePct: Math.round((mentions / totalArticles) * 1000) / 10,
      };
    })
    .filter((s) => s.mentions > 0)
    .sort((a, b) => b.mentions - a.mentions || a.label.localeCompare(b.label));

  return { companies, skills };
}

export async function getCompanyTrackerData(days = 30) {
  const windowDays = days === 7 || days === 90 ? days : 30;
  const rows = await sql<TrackerPublicationRow[]>`
    SELECT
      p.article_id,
      p.title,
      p.summary,
      p.tags,
      p.timeline_at::text AS timeline_at
    FROM publications p
    WHERE p.visibility = 'public'
      AND p.timeline_at >= now() - make_interval(days => ${windowDays})
    ORDER BY p.timeline_at DESC
    LIMIT 1500
  `;
  const { companies, skills } = aggregateLeaderboards(rows);
  return {
    windowDays,
    scannedArticles: rows.length,
    companies,
    skills,
    generatedAt: new Date().toISOString(),
  };
}
