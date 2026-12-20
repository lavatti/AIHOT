import { sql } from "@aihot/backend/db";

export interface LaborIndexDefinition {
  slug: string;
  name: string;
  description: string;
  unit: string;
  methodology: string;
}

export interface LaborIndexPoint {
  index_slug: string;
  period_date: string;
  value: number;
  delta_7d: number;
  sample_size: number;
  breakdown: Record<string, unknown>;
}

export interface IndexArticleSample {
  id: string;
  category: string | null;
  tags: string[];
  score: number | null;
  title: string;
  timeline_at: string;
}

export const INDEX_DEFINITIONS: readonly LaborIndexDefinition[] = [
  {
    slug: "hiring-momentum",
    name: "Hiring Momentum Index",
    description: "Measures net hiring demand, job openings, and recruiting expansion signals across verified labour sources.",
    unit: "index_0_100",
    methodology: "Weighted 7-day rolling share and score intensity of hiring-related publications (excluding layoff-dominant items), normalized to 0-100.",
  },
  {
    slug: "layoff-pressure",
    name: "Layoff Pressure Index",
    description: "Tracks headcount reductions, restructuring announcements, and workforce contraction signals.",
    unit: "index_0_100",
    methodology: "Weighted 7-day share and editorial score of layoff/restructuring publications, normalized to 0-100.",
  },
  {
    slug: "remote-rto-friction",
    name: "Remote & RTO Friction Index",
    description: "Captures return-to-office mandates, hybrid policy shifts, and distributed work tension.",
    unit: "index_0_100",
    methodology: "Weighted 7-day intensity of Remote & Hybrid / RTO tagged publications, normalized to 0-100.",
  },
  {
    slug: "ai-skills-shift",
    name: "AI & Skills Shift Index",
    description: "Monitors AI adoption in hiring/management, reskilling programs, and changing competency requirements.",
    unit: "index_0_100",
    methodology: "Weighted 7-day intensity of Skills & AI / Reskilling / AI in HR publications, normalized to 0-100.",
  },
];

function clampIndex(n: number): number {
  return Math.round(Math.max(0, Math.min(100, n)) * 100) / 100;
}

function hasAny(text: string, terms: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return terms.some((t) => lower.includes(t));
}

/** Pure deterministic computation from article samples (no DB or LLM calls). */
export function computeIndexPointsFromArticles(
  articles: readonly IndexArticleSample[],
  periodDate: string,
  previousValues: Readonly<Record<string, number>> = {},
): LaborIndexPoint[] {
  const total = articles.length;
  const weightSum = (items: readonly IndexArticleSample[]) =>
    items.reduce((acc, a) => acc + Math.max(0.3, Math.min(1.5, (a.score ?? 50) / 70)), 0);

  const totalWeight = Math.max(1, weightSum(articles));

  const layoffItems = articles.filter((a) =>
    a.tags.some((t) => /^layoffs?$/i.test(t)) || hasAny(a.title, ["layoff", "job cut", "redundanc", "downsiz", "furlough"]),
  );
  const hiringItems = articles.filter((a) =>
    (a.category === "ai-models" || a.tags.some((t) => /hiring|recruit/i.test(t)) || hasAny(a.title, ["hiring", "job opening", "payroll", "recruit", "talent demand"])) &&
    !layoffItems.includes(a),
  );
  const remoteItems = articles.filter((a) =>
    a.category === "tip" || a.tags.some((t) => /remote|rto|hybrid/i.test(t)) || hasAny(a.title, ["remote", "return to office", "rto", "hybrid work"]),
  );
  const aiSkillsItems = articles.filter((a) =>
    a.category === "opinion" || a.tags.some((t) => /skills|reskill|ai in hr/i.test(t)) || hasAny(a.title, ["reskill", "upskill", "ai skill", "automation", "ai agent", "workforce ai"]),
  );

  const computeScore = (items: readonly IndexArticleSample[], scaleFactor: number) => {
    if (total === 0) return 0;
    const share = weightSum(items) / totalWeight;
    return clampIndex(share * 100 * scaleFactor);
  };

  const raw: Array<{ slug: string; value: number; sampleSize: number; matched: number }> = [
    { slug: "hiring-momentum", value: computeScore(hiringItems, 1.4), sampleSize: total, matched: hiringItems.length },
    { slug: "layoff-pressure", value: computeScore(layoffItems, 1.6), sampleSize: total, matched: layoffItems.length },
    { slug: "remote-rto-friction", value: computeScore(remoteItems, 1.8), sampleSize: total, matched: remoteItems.length },
    { slug: "ai-skills-shift", value: computeScore(aiSkillsItems, 1.5), sampleSize: total, matched: aiSkillsItems.length },
  ];

  return raw.map((r) => {
    const prev = previousValues[r.slug];
    const delta = typeof prev === "number" ? Math.round((r.value - prev) * 100) / 100 : 0;
    return {
      index_slug: r.slug,
      period_date: periodDate,
      value: r.value,
      delta_7d: delta,
      sample_size: r.sampleSize,
      breakdown: { matchedArticles: r.matched, totalArticles: r.sampleSize },
    };
  });
}

export async function ensureLaborIndexDefinitions(): Promise<void> {
  for (const def of INDEX_DEFINITIONS) {
    await sql`
      INSERT INTO labor_index_definitions (slug, name, description, unit, methodology)
      VALUES (${def.slug}, ${def.name}, ${def.description}, ${def.unit}, ${def.methodology})
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        unit = EXCLUDED.unit,
        methodology = EXCLUDED.methodology,
        updated_at = now()
    `;
  }
}

export async function recomputeLaborIndices(asOfDate = new Date()): Promise<LaborIndexPoint[]> {
  await ensureLaborIndexDefinitions();
  const periodDate = asOfDate.toISOString().slice(0, 10);
  const windowEnd = asOfDate.toISOString();
  const windowStart = new Date(asOfDate.getTime() - 7 * 86_400_000).toISOString();
  const prevCutoff = new Date(asOfDate.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);

  const articles = await sql<IndexArticleSample[]>`
    SELECT article_id AS id, category, tags, score, title, timeline_at::text AS timeline_at
    FROM publications
    WHERE visibility = 'public'
      AND timeline_at >= ${windowStart}::timestamptz
      AND timeline_at <= ${windowEnd}::timestamptz
  `;

  const prevRows = await sql<Array<{ index_slug: string; value: string }>>`
    SELECT DISTINCT ON (index_slug) index_slug, value::text AS value
    FROM labor_index_points
    WHERE period_date <= ${prevCutoff}::date
    ORDER BY index_slug, period_date DESC
  `;
  const previousValues = Object.fromEntries(prevRows.map((r) => [r.index_slug, Number(r.value)]));
  const points = computeIndexPointsFromArticles(articles, periodDate, previousValues);

  for (const p of points) {
    await sql`
      INSERT INTO labor_index_points (index_slug, period_date, value, delta_7d, sample_size, breakdown)
      VALUES (${p.index_slug}, ${p.period_date}::date, ${p.value}, ${p.delta_7d}, ${p.sample_size}, ${sql.json(p.breakdown as never)})
      ON CONFLICT (index_slug, period_date) DO UPDATE SET
        value = EXCLUDED.value,
        delta_7d = EXCLUDED.delta_7d,
        sample_size = EXCLUDED.sample_size,
        breakdown = EXCLUDED.breakdown,
        computed_at = now()
    `;
  }
  return points;
}

export async function listLaborIndices(): Promise<{
  indices: Array<LaborIndexDefinition & { latest: LaborIndexPoint | null }>;
}> {
  await ensureLaborIndexDefinitions();
  const defs = await sql<LaborIndexDefinition[]>`
    SELECT slug, name, description, unit, methodology
    FROM labor_index_definitions
    ORDER BY slug ASC
  `;
  const latestRows = await sql<Array<{
    index_slug: string;
    period_date: string;
    value: string;
    delta_7d: string;
    sample_size: number;
    breakdown: Record<string, unknown>;
  }>>`
    SELECT DISTINCT ON (index_slug)
      index_slug, period_date::text AS period_date, value::text AS value, delta_7d::text AS delta_7d, sample_size, breakdown
    FROM labor_index_points
    ORDER BY index_slug, period_date DESC
  `;
  const bySlug = new Map(latestRows.map((r) => [r.index_slug, {
    index_slug: r.index_slug,
    period_date: r.period_date,
    value: Number(r.value),
    delta_7d: Number(r.delta_7d),
    sample_size: r.sample_size,
    breakdown: r.breakdown,
  }]));
  return {
    indices: defs.map((d) => ({ ...d, latest: bySlug.get(d.slug) ?? null })),
  };
}

export async function getLaborIndexDetail(slug: string): Promise<{
  definition: LaborIndexDefinition;
  series: LaborIndexPoint[];
} | null> {
  await ensureLaborIndexDefinitions();
  const [definition] = await sql<LaborIndexDefinition[]>`
    SELECT slug, name, description, unit, methodology
    FROM labor_index_definitions
    WHERE slug = ${slug}
    LIMIT 1
  `;
  if (!definition) return null;
  const rows = await sql<Array<{
    index_slug: string;
    period_date: string;
    value: string;
    delta_7d: string;
    sample_size: number;
    breakdown: Record<string, unknown>;
  }>>`
    SELECT index_slug, period_date::text AS period_date, value::text AS value, delta_7d::text AS delta_7d, sample_size, breakdown
    FROM labor_index_points
    WHERE index_slug = ${slug}
    ORDER BY period_date DESC
    LIMIT 90
  `;
  return {
    definition,
    series: rows.map((r) => ({
      index_slug: r.index_slug,
      period_date: r.period_date,
      value: Number(r.value),
      delta_7d: Number(r.delta_7d),
      sample_size: r.sample_size,
      breakdown: r.breakdown,
    })),
  };
}
