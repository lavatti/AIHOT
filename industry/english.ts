import type { CATEGORIES } from "./taxonomy.ts";

type CategoryKey = (typeof CATEGORIES)[number]["key"];

export const CATEGORY_EN: Record<CategoryKey, { label: string; feedLabel: string; section: string }> = {
  "ai-models": { label: "Hiring", feedLabel: "Hiring & Layoffs", section: "Hiring & Layoffs" },
  "ai-products": { label: "Compensation", feedLabel: "Compensation", section: "Compensation & Benefits" },
  industry: { label: "Policy", feedLabel: "Labour Policy", section: "Labour Policy" },
  paper: { label: "Research", feedLabel: "Workforce Research", section: "Workforce Research" },
  tip: { label: "Remote", feedLabel: "Remote & Hybrid", section: "Remote & Hybrid" },
  opinion: { label: "Skills", feedLabel: "Skills & AI", section: "Skills & Automation" },
};

export const TAG_EN: Record<string, string> = {
  "Hiring & Layoffs": "Hiring & Layoffs",
  Compensation: "Compensation",
  "Labour Policy": "Labour Policy",
  "Workforce Research": "Workforce Research",
  "Remote & Hybrid": "Remote & Hybrid",
  "Skills & AI": "Skills & AI",
  Layoffs: "Layoffs",
  "Pay Transparency": "Pay Transparency",
  RTO: "RTO",
  Unions: "Unions",
  "Gig Economy": "Gig Economy",
  Reskilling: "Reskilling",
  "HR Tech": "HR Tech",
  "AI in HR": "AI in HR",
  Trends: "Trends",
  Opinion: "Opinion",
  Other: "Other",
};

export const TOPIC_EN: Record<string, { name: string; definition: string }> = {
  ilo: { name: "ILO", definition: "International Labour Organization standards, reports, and global employment data." },
  oecd: { name: "OECD", definition: "OECD employment outlooks, labour market policy, and wage statistics." },
  bls: { name: "BLS", definition: "US Bureau of Labor Statistics jobs reports, payrolls, and CPI/wage data." },
  eurostat: { name: "Eurostat", definition: "European Union unemployment, labour cost, and job vacancy statistics." },
  linkedin: { name: "LinkedIn", definition: "LinkedIn Economic Graph hiring trends and workforce insights." },
  indeed: { name: "Indeed", definition: "Indeed Hiring Lab job postings, wage tracker, and recruiting trends." },
  "hiring-trends": { name: "Hiring & Layoffs", definition: "Global and regional hiring freezes, layoffs, headcount shifts, and recruiting demand." },
  compensation: { name: "Compensation & Benefits", definition: "Salary benchmarks, pay transparency laws, equity, and total rewards." },
  "remote-work": { name: "Remote & Hybrid Work", definition: "Return-to-office mandates, distributed work policies, and workplace flexibility." },
  "labour-policy": { name: "Labour Policy & Regulation", definition: "Employment law, unionization, gig-economy rules, and compliance updates." },
  "skills-ai": { name: "Skills & Automation", definition: "Workforce reskilling, AI adoption in HR, and changing job requirements." },
};

export const TOPIC_GROUP_EN: Record<string, { name: string; blurb: string }> = {
  company: { name: "Institutions & Platforms", blurb: "Labour institutions, statistical agencies, and hiring platforms" },
  field: { name: "Workforce & Hiring", blurb: "Hiring trends, compensation, remote work, and skills" },
  genre: { name: "Content Types", blurb: "Policy updates, research reports, market data, and commentary" },
};

export const RELEASE_UNIT_EN: { one: string; many: string } | undefined = undefined;
