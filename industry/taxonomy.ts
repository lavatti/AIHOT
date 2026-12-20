// LabourLens taxonomy: categories, tags, institutions/employers, and entity-identity dictionary.
// Category keys are preserved in URLs (/all?category=...) and DB records; labels and vocabularies are English LabourLens.

export const CATEGORIES = [
  { key: "ai-models", tagColor: "indigo", label: "Hiring", feedLabel: "Hiring & Layoffs", section: "Hiring & Layoffs", guide: "Hiring freezes, layoffs, headcount changes, job openings, recruiting demand, and labour-market volume shifts." },
  { key: "ai-products", tagColor: "turquoise", label: "Compensation", feedLabel: "Compensation", section: "Compensation & Benefits", guide: "Salary benchmarks, pay transparency, wage growth, executive/worker pay ratios, benefits, and total rewards." },
  { key: "industry", tagColor: "orange", label: "Policy", feedLabel: "Labour Policy", section: "Labour Policy", guide: "Employment legislation, unionization, strikes, gig-economy classification, workplace regulation, and compliance rulings." },
  { key: "paper", tagColor: "violet", label: "Research", feedLabel: "Workforce Research", section: "Workforce Research", guide: "Empirical labour studies, working papers, official statistical releases (ILO, OECD, BLS, Eurostat), and survey datasets." },
  { key: "tip", tagColor: "green", label: "Remote", feedLabel: "Remote & Hybrid", section: "Remote & Hybrid", guide: "Return-to-office mandates, distributed work models, hybrid scheduling, and workplace flexibility practices.", commentary: true },
  { key: "opinion", tagColor: "purple", label: "Skills", feedLabel: "Skills & AI", section: "Skills & Automation", guide: "Workforce reskilling, AI adoption in hiring and management, automation impact, and executive/expert commentary.", commentary: true },
] as const satisfies ReadonlyArray<{ key: string; tagColor: string; label: string; feedLabel?: string; section: string; guide: string; commentary?: true }>;

export const RELEASE: { category: string; tag: string; unit: string } | null = { category: "ai-models", tag: "Hiring & Layoffs", unit: "hiring updates" };

export const PLAIN_TERMS: readonly string[] = ["ai", "hr", "hris", "ats", "rto", "bls", "oecd", "ilo", "ceo", "ipo"];

export const ITEM_TYPES = ["model_release", "product_launch", "tool_or_prompt", "research_paper", "industry_event", "opinion_analysis", "tutorial_explainer"] as const;

// ── Tag Vocabulary ────────────────────────────────────────────────────────────────────────

export const CATEGORY_TAGS = [
  "Hiring & Layoffs",
  "Compensation",
  "Labour Policy",
  "Workforce Research",
  "Remote & Hybrid",
  "Skills & AI",
  "Trends",
  "Opinion",
  "Other",
] as const;

export const TOPIC_TAGS = [
  "Layoffs",
  "Pay Transparency",
  "RTO",
  "Unions",
  "Gig Economy",
  "Reskilling",
  "HR Tech",
  "AI in HR",
] as const;

export const ENTITY_TAGS = ["ILO", "OECD", "BLS", "Eurostat", "LinkedIn", "Indeed", "Amazon", "Google", "Microsoft", "Meta", "Oracle"] as const;

export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  hiring: "Hiring & Layoffs",
  layoffs: "Layoffs",
  "job cuts": "Layoffs",
  recruiting: "Hiring & Layoffs",
  recruitment: "Hiring & Layoffs",
  salary: "Compensation",
  wages: "Compensation",
  pay: "Compensation",
  "pay-transparency": "Pay Transparency",
  regulation: "Labour Policy",
  policy: "Labour Policy",
  "employment-law": "Labour Policy",
  union: "Unions",
  unions: "Unions",
  remote: "Remote & Hybrid",
  hybrid: "Remote & Hybrid",
  "return-to-office": "RTO",
  rto: "RTO",
  research: "Workforce Research",
  paper: "Workforce Research",
  papers: "Workforce Research",
  skills: "Skills & AI",
  upskilling: "Reskilling",
  reskilling: "Reskilling",
  automation: "Skills & AI",
  "gig-economy": "Gig Economy",
  trend: "Trends",
  trends: "Trends",
  opinion: "Opinion",
};

export const TAG_DISPLAY: Readonly<Record<string, string | null>> = {
  "Hiring & Layoffs": "Hiring & Layoffs",
  "Labour Policy": "Labour Policy",
  "Workforce Research": "Workforce Research",
  "Remote & Hybrid": "Remote & Hybrid",
  "Skills & AI": "Skills & AI",
};

// ── Institutions & Employers ──────────────────────────────────────────────────────────────

export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[]; orgNames?: string[]; otherNames?: string[]; ownerOnly?: true }> = {
  ilo: { name: "ILO", displayTag: null, aliases: ["ILO", "International Labour Organization", "International Labor Organization"] },
  oecd: { name: "OECD", displayTag: null, aliases: ["OECD", "Organisation for Economic Co-operation and Development"] },
  bls: { name: "BLS", displayTag: null, aliases: ["BLS", "Bureau of Labor Statistics", "US Bureau of Labor Statistics"] },
  eurostat: { name: "Eurostat", displayTag: null, aliases: ["Eurostat", "European Statistical Office"] },
  linkedin: { name: "LinkedIn", displayTag: null, aliases: ["LinkedIn", "LinkedIn Economic Graph"] },
  indeed: { name: "Indeed", displayTag: null, aliases: ["Indeed", "Indeed Hiring Lab"] },
  glassdoor: { name: "Glassdoor", displayTag: null, aliases: ["Glassdoor"] },
  workday: { name: "Workday", displayTag: null, aliases: ["Workday"] },
  adp: { name: "ADP", displayTag: null, aliases: ["ADP", "ADP Research"] },
  shrm: { name: "SHRM", displayTag: null, aliases: ["SHRM"] },
  cipd: { name: "CIPD", displayTag: null, aliases: ["CIPD"] },
  wef: { name: "World Economic Forum", displayTag: null, aliases: ["WEF", "World Economic Forum"] },
  amazon: { name: "Amazon", displayTag: null, aliases: ["Amazon", "AWS"] },
  google: { name: "Google", displayTag: null, aliases: ["Google", "Alphabet"] },
  microsoft: { name: "Microsoft", displayTag: null, aliases: ["Microsoft"] },
  meta: { name: "Meta", displayTag: null, aliases: ["Meta", "Facebook"] },
  oracle: { name: "Oracle", displayTag: null, aliases: ["Oracle"] },
  spotify: { name: "Spotify", displayTag: null, aliases: ["Spotify"] },
  openai: { name: "OpenAI", displayTag: null, aliases: ["OpenAI"] },
  anthropic: { name: "Anthropic", displayTag: null, aliases: ["Anthropic"] },
};

export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = [
  { id: "ilo", name: "ILO", patterns: [/\bilo\b|international labou?r organization/i] },
  { id: "oecd", name: "OECD", patterns: [/\boecd\b/i] },
  { id: "bls", name: "BLS", patterns: [/\bbls\b|bureau of labor statistics/i] },
  { id: "eurostat", name: "Eurostat", patterns: [/eurostat/i] },
  { id: "linkedin", name: "LinkedIn", patterns: [/linkedin/i] },
  { id: "indeed", name: "Indeed", patterns: [/\bindeed\b|hiring lab/i] },
  { id: "amazon", name: "Amazon", patterns: [/\bamazon\b|\baws\b/i] },
  { id: "google", name: "Google", patterns: [/\bgoogle\b|\balphabet\b/i] },
  { id: "microsoft", name: "Microsoft", patterns: [/\bmicrosoft\b/i] },
  { id: "meta", name: "Meta", patterns: [/\bMeta\b/] },
  { id: "oracle", name: "Oracle", patterns: [/\boracle\b/i] },
  { id: "spotify", name: "Spotify", patterns: [/\bspotify\b/i] },
  { id: "openai", name: "OpenAI", patterns: [/openai/i] },
  { id: "anthropic", name: "Anthropic", patterns: [/anthropic/i] },
];

export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [
  { entityId: "ilo", domains: ["ilo.org"] },
  { entityId: "oecd", domains: ["oecd.org"] },
  { entityId: "bls", domains: ["bls.gov"] },
  { entityId: "eurostat", domains: ["ec.europa.eu"] },
  { entityId: "indeed", domains: ["hiringlab.org", "indeed.com"] },
  { entityId: "linkedin", domains: ["linkedin.com"] },
  { entityId: "anthropic", domains: ["anthropic.com"] },
  { entityId: "openai", domains: ["openai.com"] },
];

export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [
  { entityId: "bls", pattern: /\bU\.?S\.?\s+Bureau of Labor Statistics\b/i },
  { entityId: "ilo", pattern: /\bInternational Labou?r Organization\b/i },
];

export const GROUPING_PACK = {
  entities: [
    { id: "ilo", pattern: /\bilo\b|international labou?r organization/i },
    { id: "oecd", pattern: /\boecd\b/i },
    { id: "bls", pattern: /\bbls\b|bureau of labor statistics/i },
    { id: "eurostat", pattern: /eurostat/i },
    { id: "linkedin", pattern: /linkedin/i },
    { id: "indeed", pattern: /\bindeed\b|hiring lab/i },
    { id: "amazon", pattern: /\bamazon\b|\baws\b/i },
    { id: "google", pattern: /\bgoogle\b|\balphabet\b/i },
    { id: "microsoft", pattern: /\bmicrosoft\b/i },
    { id: "meta", pattern: /\bmeta\b/i },
    { id: "oracle", pattern: /\boracle\b/i },
    { id: "spotify", pattern: /\bspotify\b/i },
    { id: "openai", pattern: /openai/i },
    { id: "anthropic", pattern: /anthropic/i },
    { id: "workday", pattern: /\bworkday\b/i },
    { id: "adp", pattern: /\badp\b/i },
    { id: "shrm", pattern: /\bshrm\b/i },
    { id: "cipd", pattern: /\bcipd\b/i },
  ],
  productFamilies: [
    "workday",
    "greenhouse",
    "lever",
    "linkedin\\s+recruiter",
    "indeed\\s+hiring\\s+lab",
  ],
  familyAliases: {},
  ambiguousBareFamilies: [],
  hostSurfaces: [],
  benchmarks: [
    { id: "jolts", pattern: /\bjolts\b/i },
    { id: "nonfarm-payrolls", pattern: /nonfarm\s+payrolls/i },
    { id: "unemployment-rate", pattern: /unemployment\s+rate/i },
    { id: "wage-tracker", pattern: /wage\s+tracker/i },
  ],
  researchOrgs: ["ilo", "oecd", "bls", "eurostat", "nber", "epi", "pew", "gallup", "mckinsey", "gartner", "forrester"],
  rollingUrlPrefixes: [
    "https://www.bls.gov/news.release/",
    "https://www.hiringlab.org/",
  ],
} as const satisfies {
  readonly entities: ReadonlyArray<{ readonly id: string; readonly pattern: RegExp }>;
  readonly productFamilies: readonly string[];
  readonly familyAliases?: Readonly<Record<string, string>>;
  readonly ambiguousBareFamilies?: readonly string[];
  readonly hostSurfaces: readonly RegExp[];
  readonly benchmarks: ReadonlyArray<{ readonly id: string; readonly pattern: RegExp }>;
  readonly researchOrgs: readonly string[];
  readonly rollingUrlPrefixes: readonly string[];
};
