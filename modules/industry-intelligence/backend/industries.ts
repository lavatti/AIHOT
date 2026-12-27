import { sql } from "@aihot/backend/db";

export interface IndustryDefinition {
  slug: string;
  name: string;
  sector_group: string;
  description: string;
}

export const INDUSTRY_SEED: readonly IndustryDefinition[] = [
  {
    slug: "tech",
    name: "Technology & AI",
    sector_group: "Digital",
    description: "Software, AI engineering, cloud, cybersecurity, semiconductors, and big-tech workforce shifts.",
  },
  {
    slug: "finance",
    name: "Finance & Banking",
    sector_group: "Financial",
    description: "Banking, fintech, asset management, insurance, and capital-markets hiring and restructuring.",
  },
  {
    slug: "healthcare",
    name: "Healthcare & Biotech",
    sector_group: "Life Sciences",
    description: "Hospitals, pharma, biotech, clinical staffing, and medtech workforce trends.",
  },
  {
    slug: "manufacturing",
    name: "Manufacturing & Supply Chain",
    sector_group: "Industrial",
    description: "Industrial automation, robotics, automotive, aerospace, and logistics employment signals.",
  },
  {
    slug: "retail",
    name: "Retail & E-Commerce",
    sector_group: "Consumer",
    description: "Retail, e-commerce, hospitality, warehouse, and frontline workforce dynamics.",
  },
  {
    slug: "energy",
    name: "Energy & Climate",
    sector_group: "Industrial",
    description: "Renewables, utilities, oil & gas, grid infrastructure, and climate-tech hiring.",
  },
  {
    slug: "education",
    name: "Education & EdTech",
    sector_group: "Public & Social",
    description: "Higher education, schools, academic hiring, reskilling, and edtech platforms.",
  },
  {
    slug: "consulting",
    name: "Consulting & Professional Services",
    sector_group: "Business Services",
    description: "Management consulting, legal, accounting, and professional services headcount trends.",
  },
];

const PATTERNS: ReadonlyArray<{ slug: string; re: RegExp }> = [
  { slug: "tech", re: /\b(software|saas|artificial intelligence|\bai\b|semiconductor|cloud|cybersecurity|big tech|startup|developer|engineering|openai|anthropic|google|microsoft|meta|nvidia|amazon)\b/i },
  { slug: "finance", re: /\b(bank|banking|fintech|investment|hedge fund|private equity|insurance|wall street|goldman|jpmorgan|citi|citigroup|ubs)\b/i },
  { slug: "healthcare", re: /\b(hospital|pharma|biotech|nursing|physician|clinical|medtech|healthcare|health system|medical)\b/i },
  { slug: "manufacturing", re: /\b(manufacturing|factory|automotive|\bev\b|aerospace|robotics|supply chain|logistics|industrial|boeing|tesla)\b/i },
  { slug: "retail", re: /\b(retail|e-?commerce|walmart|target|consumer|hospitality|restaurant|warehouse|frontline|grocery)\b/i },
  { slug: "energy", re: /\b(energy|oil|gas|renewable|solar|wind|utility|battery|grid|climate|clean tech|cleantech)\b/i },
  { slug: "education", re: /\b(university|college|school|teacher|higher education|edtech|campus|academic|professor|student)\b/i },
  { slug: "consulting", re: /\b(consulting|deloitte|mckinsey|pwc|kpmg|accenture|\bey\b|law firm|legal|accounting|advisory)\b/i },
];

const KNOWN_INDUSTRY_SLUGS = new Set(INDUSTRY_SEED.map((i) => i.slug));

/**
 * Pure deterministic industry detector. Returns matching sectors sorted by confidence.
 * Falls back to explicit `industry:<slug>` tags from the source when text does not match.
 */
export function detectIndustriesFromText(
  title: string,
  summary = "",
  tags: readonly string[] = [],
  sourceTags: readonly string[] = [],
): Array<{ slug: string; confidence: number }> {
  const haystack = `${title} ${summary} ${tags.join(" ")}`;
  const matches: Array<{ slug: string; confidence: number }> = [];
  const seen = new Set<string>();
  for (const p of PATTERNS) {
    const titleHit = p.re.test(title);
    const bodyHit = titleHit || p.re.test(haystack);
    if (bodyHit) {
      matches.push({ slug: p.slug, confidence: titleHit ? 0.9 : 0.75 });
      seen.add(p.slug);
    }
  }
  for (const st of sourceTags) {
    if (!st.startsWith("industry:")) continue;
    const slug = st.slice("industry:".length).trim().toLowerCase();
    if (slug && KNOWN_INDUSTRY_SLUGS.has(slug) && !seen.has(slug)) {
      matches.push({ slug, confidence: 0.7 });
      seen.add(slug);
    }
  }
  return matches.sort((a, b) => b.confidence - a.confidence || a.slug.localeCompare(b.slug));
}

export async function ensureIndustriesSeeded(): Promise<void> {
  for (const ind of INDUSTRY_SEED) {
    await sql`
      INSERT INTO industries (slug, name, sector_group, description)
      VALUES (${ind.slug}, ${ind.name}, ${ind.sector_group}, ${ind.description})
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        sector_group = EXCLUDED.sector_group,
        description = EXCLUDED.description
    `;
  }
}

export async function syncIndustryArticleTags(limit = 200): Promise<{ tagged: number }> {
  await ensureIndustriesSeeded();
  const rows = await sql<Array<{ article_id: string; title: string; summary: string | null; tags: string[] | null; source_tags: string[] | null }>>`
    SELECT p.article_id, COALESCE(NULLIF(p.original_title, ''), p.title) AS title, p.summary, p.tags, s.tags AS source_tags
    FROM publications p
    LEFT JOIN sources s ON s.id = p.source_id
    LEFT JOIN industry_article_tags iat ON iat.article_id = p.article_id
    WHERE NOT p.suppress_original
      AND p.visibility = 'public'
      AND iat.article_id IS NULL
    ORDER BY p.timeline_at DESC
    LIMIT ${Math.max(1, Math.min(500, limit))}
  `;

  let tagged = 0;
  for (const row of rows) {
    const matches = detectIndustriesFromText(row.title, row.summary ?? "", row.tags ?? [], row.source_tags ?? []);
    for (const m of matches) {
      await sql`
        INSERT INTO industry_article_tags (article_id, industry_slug, confidence)
        VALUES (${row.article_id}, ${m.slug}, ${m.confidence})
        ON CONFLICT (article_id, industry_slug) DO NOTHING
      `;
      tagged++;
    }
  }
  return { tagged };
}

export interface IndustrySummaryRow {
  slug: string;
  name: string;
  sector_group: string;
  description: string;
  article_count: number;
  signals_7d: number;
  hiring_count: number;
  layoff_count: number;
  rto_count: number;
}

export async function listIndustriesSummary(): Promise<{ industries: IndustrySummaryRow[] }> {
  await ensureIndustriesSeeded();
  const industries = await sql<IndustrySummaryRow[]>`
    SELECT i.slug, i.name, i.sector_group, i.description,
      COUNT(DISTINCT p.article_id)::int AS article_count,
      COUNT(DISTINCT p.article_id) FILTER (WHERE p.timeline_at >= now() - interval '7 days')::int AS signals_7d,
      COUNT(DISTINCT p.article_id) FILTER (WHERE (p.title || ' ' || COALESCE(p.summary, '')) ~* '\\m(hir(e|es|ing)|recruit\\w*|job openings?|new roles?|vacanc(y|ies))\\M')::int AS hiring_count,
      COUNT(DISTINCT p.article_id) FILTER (WHERE (p.title || ' ' || COALESCE(p.summary, '')) ~* '\\m(layoffs?|laid off|job cuts?|redundanc\\w*|dismiss\\w*|downsiz\\w*|hiring freeze)\\M')::int AS layoff_count,
      COUNT(DISTINCT p.article_id) FILTER (WHERE (p.title || ' ' || COALESCE(p.summary, '')) ~* '\\m(return[- ]to[- ]office|rto|in[- ]office mandate|hybrid mandate)\\M')::int AS rto_count
    FROM industries i
    LEFT JOIN industry_article_tags t ON t.industry_slug = i.slug
    LEFT JOIN publications p ON p.article_id = t.article_id
      AND NOT p.suppress_original
      AND p.visibility = 'public'
    WHERE i.active_flag = true
    GROUP BY i.slug, i.name, i.sector_group, i.description
    ORDER BY article_count DESC, i.name ASC
  `;
  return { industries };
}

export interface IndustryDossier {
  industry: IndustryDefinition;
  articles: Array<{
    id: string;
    title: string;
    summary: string | null;
    url: string;
    score: number | null;
    timeline_at: string;
    source_name: string;
  }>;
}

export async function getIndustryDossier(slug: string): Promise<IndustryDossier | null> {
  await ensureIndustriesSeeded();
  const indRows = await sql<IndustryDefinition[]>`
    SELECT slug, name, sector_group, description
    FROM industries
    WHERE slug = ${slug} AND active_flag = true
    LIMIT 1
  `;
  const industry = indRows[0];
  if (!industry) return null;

  const articles = await sql<IndustryDossier["articles"]>`
    SELECT p.article_id AS id,
      COALESCE(NULLIF(p.original_title, ''), p.title) AS title,
      p.summary,
      p.url,
      p.score::float8 AS score,
      p.timeline_at::text AS timeline_at,
      COALESCE(s.name, 'Source') AS source_name
    FROM industry_article_tags t
    JOIN publications p ON p.article_id = t.article_id
    LEFT JOIN sources s ON s.id = p.source_id
    WHERE t.industry_slug = ${slug}
      AND NOT p.suppress_original
      AND p.visibility = 'public'
    ORDER BY p.timeline_at DESC
    LIMIT 30
  `;
  return { industry, articles };
}
