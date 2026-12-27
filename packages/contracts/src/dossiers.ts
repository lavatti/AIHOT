export interface RelatedDossierLink {
  kind: "country" | "industry" | "profession" | "company" | "index";
  label: string;
  labelRu: string;
  to: string;
}

const COUNTRY_RULES: ReadonlyArray<{ code: string; label: string; labelRu: string; pattern: RegExp }> = [
  { code: "us", label: "US Market", labelRu: "США", pattern: /\b(u\.?s\.?a?|united states|american|bls|federal reserve)\b/i },
  { code: "gb", label: "UK Market", labelRu: "Великобритания", pattern: /\b(u\.?k\.?|united kingdom|britain|british|london|ons)\b/i },
  { code: "eu", label: "EU Market", labelRu: "ЕС", pattern: /\b(eu|european union|eurozone|eurostat|brussels)\b/i },
  { code: "de", label: "Germany", labelRu: "Германия", pattern: /\b(germany|german|berlin|munich)\b/i },
  { code: "fr", label: "France", labelRu: "Франция", pattern: /\b(france|french|paris)\b/i },
  { code: "ca", label: "Canada", labelRu: "Канада", pattern: /\b(canada|canadian|toronto|ottawa)\b/i },
  { code: "au", label: "Australia", labelRu: "Австралия", pattern: /\b(australia|australian|sydney|melbourne)\b/i },
  { code: "ae", label: "UAE", labelRu: "ОАЭ", pattern: /\b(uae|united arab emirates|dubai|abu dhabi)\b/i },
  { code: "sa", label: "Saudi Arabia", labelRu: "Саудовская Аравия", pattern: /\b(saudi arabia|saudi|riyadh)\b/i },
  { code: "eg", label: "Egypt", labelRu: "Египет", pattern: /\b(egypt|egyptian|cairo|capmas)\b/i },
  { code: "sg", label: "Singapore", labelRu: "Сингапур", pattern: /\b(singapore)\b/i },
  { code: "in", label: "India", labelRu: "Индия", pattern: /\b(india|indian|bengaluru|mumbai)\b/i },
  { code: "jp", label: "Japan", labelRu: "Япония", pattern: /\b(japan|japanese|tokyo)\b/i },
];

const INDUSTRY_RULES: ReadonlyArray<{ slug: string; label: string; labelRu: string; pattern: RegExp }> = [
  { slug: "technology", label: "Technology", labelRu: "Технологии", pattern: /\b(tech|software|ai|semiconductor|cloud|saas|developer)\b/i },
  { slug: "finance", label: "Finance & Banking", labelRu: "Финансы", pattern: /\b(bank|banking|finance|fintech|wall street|insurance)\b/i },
  { slug: "healthcare", label: "Healthcare", labelRu: "Медицина", pattern: /\b(healthcare|hospital|nurse|nursing|pharma|clinical)\b/i },
  { slug: "manufacturing", label: "Manufacturing", labelRu: "Производство", pattern: /\b(manufacturing|factory|industrial|automotive|supply chain)\b/i },
  { slug: "retail", label: "Retail & Logistics", labelRu: "Ритейл и логистика", pattern: /\b(retail|logistics|warehouse|e-commerce|delivery)\b/i },
  { slug: "energy", label: "Energy & Climate", labelRu: "Энергетика", pattern: /\b(energy|oil|gas|renewable|solar|grid)\b/i },
  { slug: "education", label: "Education", labelRu: "Образование", pattern: /\b(education|university|campus|training|reskilling)\b/i },
  { slug: "consulting", label: "Consulting", labelRu: "Консалтинг", pattern: /\b(consulting|advisory|deloitte|mckinsey|accenture|pwc)\b/i },
];

const PROFESSION_RULES: ReadonlyArray<{ slug: string; label: string; labelRu: string; pattern: RegExp }> = [
  { slug: "software-engineers", label: "Software Engineers", labelRu: "Разработчики", pattern: /\b(software engineer|developer|swe|devops|backend|frontend)\b/i },
  { slug: "ai-ml-engineers", label: "AI & ML Engineers", labelRu: "AI/ML-инженеры", pattern: /\b(ai engineer|machine learning|llm|genai|data scientist)\b/i },
  { slug: "hr-talent-acquisition", label: "HR & Talent", labelRu: "HR и рекрутинг", pattern: /\b(recruiter|talent acquisition|hrbp|human resources|hiring manager)\b/i },
  { slug: "compensation-benefits", label: "Compensation & Benefits", labelRu: "C&B и зарплаты", pattern: /\b(compensation|pay transparency|salary band|total rewards)\b/i },
  { slug: "registered-nurse", label: "Registered Nurses", labelRu: "Медперсонал", pattern: /\b(nurse|nursing|physician|clinical staff)\b/i },
];

/** Extracts up to 6 cross-module dossier links from text/tags for internal SEO linking. */
export function extractRelatedDossiers(input: {
  title?: string | null;
  summary?: string | null;
  tags?: readonly string[];
  category?: string | null;
}): RelatedDossierLink[] {
  const hay = [input.title ?? "", input.summary ?? "", input.category ?? "", ...(input.tags ?? [])].join(" ");
  const out: RelatedDossierLink[] = [];
  const seen = new Set<string>();
  const push = (item: RelatedDossierLink) => {
    if (seen.has(item.to) || out.length >= 6) return;
    seen.add(item.to);
    out.push(item);
  };

  for (const r of COUNTRY_RULES) {
    if (r.pattern.test(hay)) {
      push({ kind: "country", label: r.label, labelRu: r.labelRu, to: `/countries/${r.code}` });
      break;
    }
  }
  for (const r of INDUSTRY_RULES) {
    if (r.pattern.test(hay)) {
      push({ kind: "industry", label: r.label, labelRu: r.labelRu, to: `/industries/${r.slug}` });
      break;
    }
  }
  for (const r of PROFESSION_RULES) {
    if (r.pattern.test(hay)) {
      push({ kind: "profession", label: r.label, labelRu: r.labelRu, to: `/professions/${r.slug}` });
      break;
    }
  }

  push({ kind: "company", label: "Company Tracker", labelRu: "Трекер компаний", to: "/companies" });
  push({ kind: "index", label: "Market Indices", labelRu: "Индексы рынка", to: "/indices" });
  return out;
}
