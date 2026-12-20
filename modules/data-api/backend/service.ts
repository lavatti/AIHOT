import { sql } from "@aihot/backend/db";

export interface DataApiPlan {
  slug: string;
  name: string;
  rate_limit_rpm: number;
  monthly_quota: number;
  allowed_endpoints: string[];
}

export const DEFAULT_PLANS: readonly DataApiPlan[] = [
  {
    slug: "community",
    name: "Community / Research",
    rate_limit_rpm: 60,
    monthly_quota: 50_000,
    allowed_endpoints: ["/api/data/v1/signals", "/api/data/v1/indices", "/api/data/v1/countries"],
  },
  {
    slug: "enterprise",
    name: "Enterprise Data Feed",
    rate_limit_rpm: 600,
    monthly_quota: 2_000_000,
    allowed_endpoints: ["/api/data/v1/signals", "/api/data/v1/indices", "/api/data/v1/countries"],
  },
];

export async function ensureDataApiPlans(): Promise<DataApiPlan[]> {
  for (const p of DEFAULT_PLANS) {
    await sql`
      INSERT INTO data_api_plans (slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints)
      VALUES (${p.slug}, ${p.name}, ${p.rate_limit_rpm}, ${p.monthly_quota}, ${p.allowed_endpoints})
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        rate_limit_rpm = EXCLUDED.rate_limit_rpm,
        monthly_quota = EXCLUDED.monthly_quota,
        allowed_endpoints = EXCLUDED.allowed_endpoints
    `;
  }
  return sql<DataApiPlan[]>`
    SELECT slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints
    FROM data_api_plans
    ORDER BY rate_limit_rpm ASC
  `;
}

export async function recordDataApiUsage(tokenId: number, endpoint: string, isError = false): Promise<void> {
  await sql`
    INSERT INTO data_api_usage_daily (token_id, day, endpoint, request_count, error_count)
    VALUES (${tokenId}, CURRENT_DATE, ${endpoint}, 1, ${isError ? 1 : 0})
    ON CONFLICT (token_id, day, endpoint) DO UPDATE SET
      request_count = data_api_usage_daily.request_count + 1,
      error_count = data_api_usage_daily.error_count + ${isError ? 1 : 0}
  `;
}

export async function queryDataSignals(opts: { limit?: number; category?: string } = {}) {
  const limit = Number.isFinite(opts.limit) ? Math.max(1, Math.min(100, Math.trunc(opts.limit!))) : 25;
  const category = opts.category?.trim() || null;
  const rows = category
    ? await sql<Array<{ article_id: string; title: string; summary: string | null; category: string | null; tags: string[]; score: number | null; timeline_at: string }>>`
        SELECT article_id, title, summary, category, tags, score, timeline_at::text AS timeline_at
        FROM publications
        WHERE visibility = 'public' AND category = ${category}
        ORDER BY timeline_at DESC
        LIMIT ${limit}
      `
    : await sql<Array<{ article_id: string; title: string; summary: string | null; category: string | null; tags: string[]; score: number | null; timeline_at: string }>>`
        SELECT article_id, title, summary, category, tags, score, timeline_at::text AS timeline_at
        FROM publications
        WHERE visibility = 'public'
        ORDER BY timeline_at DESC
        LIMIT ${limit}
      `;
  return { count: rows.length, signals: rows };
}

export async function queryDataIndices() {
  const rows = await sql<Array<{ slug: string; name: string; unit: string; period_date: string | null; value: string | null; delta_7d: string | null }>>`
    SELECT d.slug, d.name, d.unit, p.period_date::text AS period_date, p.value::text AS value, p.delta_7d::text AS delta_7d
    FROM labor_index_definitions d
    LEFT JOIN LATERAL (
      SELECT period_date, value, delta_7d
      FROM labor_index_points
      WHERE index_slug = d.slug
      ORDER BY period_date DESC
      LIMIT 1
    ) p ON true
    ORDER BY d.slug ASC
  `.catch(() => []);
  return {
    indices: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      unit: r.unit,
      period_date: r.period_date,
      value: r.value === null ? null : Number(r.value),
      delta_7d: r.delta_7d === null ? null : Number(r.delta_7d),
    })),
  };
}

export async function queryDataCountries() {
  const rows = await sql<Array<{ code: string; name: string; region: string; currency: string; signal_count: number }>>`
    SELECT c.code, c.name, c.region, c.currency, count(cat.article_id)::int AS signal_count
    FROM countries c
    LEFT JOIN country_article_tags cat ON cat.country_code = c.code
    WHERE c.active_flag = true
    GROUP BY c.code, c.name, c.region, c.currency
    ORDER BY signal_count DESC, c.code ASC
  `.catch(() => []);
  return { countries: rows };
}
