import { sql } from "@aihot/backend/db";

export interface ProfessionDef {
  slug: string;
  socCode: string; // Official O*NET-SOC 2019 code
  title: string;
  titleRu: string;
  family: string;
  description: string;
  pattern: RegExp;
}

/**
 * Core high-demand LinkedIn occupations anchored to official O*NET-SOC 2019 codes.
 * Extensible via full O*NET/ESCO bulk import without changing API or UI contracts.
 */
export const PROFESSIONS: readonly ProfessionDef[] = [
  { slug: "software-developer", socCode: "15-1252.00", title: "Software Developer", titleRu: "Разработчик ПО", family: "Technology & AI", description: "Application and systems engineers building software, APIs, and AI-enabled products.", pattern: /\b(software (engineer|developer)|backend|frontend|full[- ]?stack|coding|programming)\b/i },
  { slug: "ai-ml-engineer", socCode: "15-2051.00", title: "AI & ML Engineer", titleRu: "AI / ML-инженер", family: "Technology & AI", description: "Machine learning engineers, LLM specialists, and applied AI researchers.", pattern: /\b(ai engineer|ml engineer|machine learning|llm engineer|data scientist|ai talent|ai researcher)\b/i },
  { slug: "cybersecurity-analyst", socCode: "15-1212.00", title: "Cybersecurity Analyst", titleRu: "Специалист по кибербезопасности", family: "Technology & AI", description: "Information security engineers protecting enterprise systems and cloud workloads.", pattern: /\b(cybersecurity|infosec|security engineer|ciso|soc analyst)\b/i },
  { slug: "data-analyst", socCode: "15-2051.01", title: "Data Analyst & BI", titleRu: "Аналитик данных / BI", family: "Technology & AI", description: "Analytics specialists turning workforce, product, and financial data into decisions.", pattern: /\b(data analyst|business intelligence|people analytics|analytics engineer|sql)\b/i },
  { slug: "product-manager", socCode: "15-1299.09", title: "Product Manager", titleRu: "Продакт-менеджер", family: "Technology & AI", description: "Product leaders owning roadmap, discovery, and cross-functional delivery.", pattern: /\b(product manager|product management|head of product|chief product)\b/i },
  { slug: "devops-cloud-engineer", socCode: "15-1244.00", title: "Cloud & DevOps Engineer", titleRu: "Cloud / DevOps-инженер", family: "Technology & AI", description: "Platform, SRE, and infrastructure specialists managing cloud reliability and cost.", pattern: /\b(devops|cloud engineer|sre|site reliability|platform engineer|kubernetes)\b/i },
  { slug: "hr-manager", socCode: "11-3121.00", title: "HR Manager & People Lead", titleRu: "HR-менеджер / People Lead", family: "HR & Recruiting", description: "People leaders overseeing workforce planning, retention, compliance, and culture.", pattern: /\b(hr manager|hr leader|chief people officer|chro|human resources|people operations)\b/i },
  { slug: "recruiter-talent-acq", socCode: "13-1071.00", title: "Recruiter & Talent Acquisition", titleRu: "Рекрутер / Talent Acquisition", family: "HR & Recruiting", description: "Sourcers and talent acquisition teams running hiring funnels and employer branding.", pattern: /\b(recruiter|recruiting|talent acquisition|sourcer|headhunter|hiring funnel)\b/i },
  { slug: "compensation-benefits", socCode: "13-1141.00", title: "Compensation & Benefits", titleRu: "C&B / Компенсации и льготы", family: "HR & Recruiting", description: "Total rewards analysts designing salary bands, pay transparency, and equity programs.", pattern: /\b(compensation|total rewards|pay transparency|salary band|benefits|payroll)\b/i },
  { slug: "learning-development", socCode: "13-1151.00", title: "Learning & Development", titleRu: "L&D / Обучение и развитие", family: "HR & Recruiting", description: "Reskilling, upskilling, and corporate academy leads adapting staff to AI tools.", pattern: /\b(learning and development|l&d|reskill|upskill|corporate training|retraining)\b/i },
  { slug: "financial-analyst", socCode: "13-2051.00", title: "Financial Analyst", titleRu: "Финансовый аналитик", family: "Finance & Banking", description: "FP&A, equity research, and capital-markets analysts tracking corporate performance.", pattern: /\b(financial analyst|fp&a|investment banker|wall street|banker|banking jobs)\b/i },
  { slug: "accountant-auditor", socCode: "13-2011.00", title: "Accountant & Auditor", titleRu: "Бухгалтер и аудитор", family: "Finance & Banking", description: "CPAs, controllers, and internal auditors navigating reporting and AI automation.", pattern: /\b(accountant|accounting|auditor|audit|controller|cpa)\b/i },
  { slug: "compliance-legal", socCode: "13-1041.00", title: "Employment Counsel & Compliance", titleRu: "Трудовой юрист / Compliance", family: "Policy & Legal", description: "Legal and compliance specialists handling labour law, dismissals, and AI regulation.", pattern: /\b(employment law|labour law|labor law|compliance|general counsel|hr legal|directive)\b/i },
  { slug: "management-consultant", socCode: "13-1111.00", title: "Management Consultant", titleRu: "Управленческий консультант", family: "Consulting", description: "Strategy and operations advisors supporting restructuring and transformation.", pattern: /\b(consultant|consulting|advisory|mckinsey|bcg|deloitte|pwc|kpmg|accenture)\b/i },
  { slug: "project-manager", socCode: "13-1082.00", title: "Project & Program Manager", titleRu: "Проект-менеджер", family: "Operations", description: "Delivery leads coordinating schedules, budgets, and cross-team execution.", pattern: /\b(project manager|program manager|scrum master|pmo|delivery manager)\b/i },
  { slug: "operations-manager", socCode: "11-1021.00", title: "Operations Manager", titleRu: "Операционный менеджер", family: "Operations", description: "General and operational leaders driving efficiency, staffing, and supply continuity.", pattern: /\b(operations manager|coo|operational|headcount|workforce planning)\b/i },
  { slug: "marketing-manager", socCode: "11-2021.00", title: "Marketing & Growth Lead", titleRu: "Маркетолог / Growth Lead", family: "Commercial", description: "Brand, performance, and demand-generation specialists navigating AI content shifts.", pattern: /\b(marketing manager|cmo|growth marketing|content marketing|seo|demand gen)\b/i },
  { slug: "sales-executive", socCode: "41-4011.00", title: "Sales & Account Executive", titleRu: "Менеджер по продажам / AE", family: "Commercial", description: "B2B account executives, SDRs, and revenue leaders across enterprise pipelines.", pattern: /\b(account executive|sales manager|sales rep|sdr|bdr|revenue officer|cro)\b/i },
  { slug: "customer-success", socCode: "43-4051.00", title: "Customer Success & Support", titleRu: "Customer Success / Поддержка", family: "Commercial", description: "Customer operations and support teams evolving alongside AI service agents.", pattern: /\b(customer success|customer support|contact center|call center|service desk)\b/i },
  { slug: "supply-chain-manager", socCode: "11-3071.00", title: "Supply Chain & Logistics", titleRu: "Логистика и цепочки поставок", family: "Manufacturing", description: "Procurement, logistics, and warehouse operations leaders managing global flows.", pattern: /\b(supply chain|logistics|procurement|warehouse|freight|inventory)\b/i },
  { slug: "registered-nurse", socCode: "29-1141.00", title: "Registered Nurse & Clinical", titleRu: "Медперсонал и клиницисты", family: "Healthcare", description: "Nursing and clinical care staff facing persistent shortages and wage pressure.", pattern: /\b(nurses?|nursing|physicians?|clinical staff|hospital staff|healthcare workers?)\b/i },
  { slug: "energy-engineer", socCode: "17-2199.03", title: "Energy & Climate Engineer", titleRu: "Инженер энергетики и климата", family: "Energy", description: "Engineers building renewables, grid infrastructure, and decarbonization projects.", pattern: /\b(renewable|grid engineer|solar|wind energy|energy transition|climate tech)\b/i },
  { slug: "educator-faculty", socCode: "25-1000.00", title: "Educator & University Faculty", titleRu: "Преподаватель и сфера образования", family: "Education", description: "Teachers, professors, and academic staff adapting curricula for AI literacy.", pattern: /\b(teacher|professor|faculty|university|higher education|edtech)\b/i },
  { slug: "manufacturing-tech", socCode: "17-2112.00", title: "Manufacturing & Robotics", titleRu: "Производство и робототехника", family: "Manufacturing", description: "Industrial engineers and technicians operating automated factories and robotics.", pattern: /\b(manufacturing|robotics|factory worker|automation engineer|industrial engineer)\b/i },
];

export function matchProfessions(title: string, summary = "", tags: readonly string[] = []): string[] {
  const hay = `${title}\n${summary}\n${tags.join(" ")}`;
  return PROFESSIONS.filter((p) => p.pattern.test(hay)).map((p) => p.slug);
}

export async function listProfessionsSummary(days = 30) {
  const windowDays = days === 7 || days === 90 ? days : 30;
  const rows = await sql<Array<{ article_id: string; title: string; summary: string | null; tags: string[] | null; timeline_at: string }>>`
    SELECT article_id, title, summary, tags, timeline_at::text AS timeline_at
    FROM publications
    WHERE visibility = 'public'
      AND timeline_at >= now() - make_interval(days => ${windowDays})
    ORDER BY timeline_at DESC
    LIMIT 1500
  `;

  const counts = new Map<string, number>();
  const latest = new Map<string, { articleId: string; title: string; at: string }>();

  for (const r of rows) {
    const matched = matchProfessions(r.title, r.summary ?? "", r.tags ?? []);
    for (const slug of matched) {
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
      if (!latest.has(slug)) {
        latest.set(slug, { articleId: r.article_id, title: r.title, at: r.timeline_at });
      }
    }
  }

  const professions = PROFESSIONS.map((p) => ({
    slug: p.slug,
    socCode: p.socCode,
    title: p.title,
    titleRu: p.titleRu,
    family: p.family,
    description: p.description,
    signalCount: counts.get(p.slug) ?? 0,
    latest: latest.get(p.slug) ?? null,
  })).sort((a, b) => b.signalCount - a.signalCount || a.title.localeCompare(b.title));

  return { windowDays, scannedArticles: rows.length, professions };
}

export async function getProfessionDetail(slug: string, days = 90) {
  const def = PROFESSIONS.find((p) => p.slug === slug);
  if (!def) return null;
  const windowDays = days === 7 || days === 30 ? days : 90;
  const rows = await sql<Array<{ article_id: string; title: string; summary: string | null; tags: string[] | null; timeline_at: string; score: number | null }>>`
    SELECT article_id, title, summary, tags, timeline_at::text AS timeline_at, score::float8 AS score
    FROM publications
    WHERE visibility = 'public'
      AND timeline_at >= now() - make_interval(days => ${windowDays})
    ORDER BY timeline_at DESC
    LIMIT 1500
  `;

  const articles = rows
    .filter((r) => def.pattern.test(`${r.title}\n${r.summary ?? ""}\n${(r.tags ?? []).join(" ")}`))
    .slice(0, 40)
    .map((r) => ({
      articleId: r.article_id,
      title: r.title,
      summary: r.summary,
      timelineAt: r.timeline_at,
      score: r.score,
    }));

  return {
    profession: {
      slug: def.slug,
      socCode: def.socCode,
      title: def.title,
      titleRu: def.titleRu,
      family: def.family,
      description: def.description,
    },
    windowDays,
    articles,
  };
}
