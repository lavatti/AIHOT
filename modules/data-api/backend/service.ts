import { sql } from "@aihot/backend/db";

export interface DataApiPlan {
  slug: string;
  name: string;
  rate_limit_rpm: number;
  monthly_quota: number;
  allowed_endpoints: string[];
}

export interface DataApiKeyBinding {
  token_id: number;
  plan_slug: string;
  org_name: string;
  enabled: boolean;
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

const rpmBuckets = new Map<number, number[]>();

export function clearRpmBuckets(): void {
  rpmBuckets.clear();
}

export function checkRpmLimit(
  tokenId: number,
  rpm: number,
  nowMs = Date.now(),
): { allowed: boolean; limit: number; remaining: number; resetSeconds: number } {
  const limit = Math.max(1, rpm);
  const cutoff = nowMs - 60_000;
  const recent = (rpmBuckets.get(tokenId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= limit) {
    const oldest = recent[0] ?? nowMs;
    const resetSeconds = Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000));
    rpmBuckets.set(tokenId, recent);
    return { allowed: false, limit, remaining: 0, resetSeconds };
  }
  recent.push(nowMs);
  rpmBuckets.set(tokenId, recent);
  return { allowed: true, limit, remaining: Math.max(0, limit - recent.length), resetSeconds: 60 };
}

export function utcMonthBounds(now = new Date()): { today: string; monthStart: string; nextMonthResetSeconds: number } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const today = now.toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonthStartMs = Date.UTC(y, m + 1, 1, 0, 0, 0, 0);
  const nextMonthResetSeconds = Math.max(1, Math.ceil((nextMonthStartMs - now.getTime()) / 1000));
  return { today, monthStart, nextMonthResetSeconds };
}

export async function ensureDataApiPlans(): Promise<DataApiPlan[]> {
  for (const p of DEFAULT_PLANS) {
    await sql`
      INSERT INTO data_api_plans (slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints)
      VALUES (${p.slug}, ${p.name}, ${p.rate_limit_rpm}, ${p.monthly_quota}, ${p.allowed_endpoints})
      ON CONFLICT (slug) DO NOTHING
    `;
  }
  return sql<DataApiPlan[]>`
    SELECT slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints
    FROM data_api_plans
    ORDER BY rate_limit_rpm ASC
  `;
}

export async function getDataApiKeyBinding(tokenId: number): Promise<DataApiKeyBinding | null> {
  await ensureDataApiPlans();
  const [row] = await sql<DataApiKeyBinding[]>`
    SELECT k.token_id::int AS token_id, k.plan_slug, k.org_name, k.enabled,
           p.rate_limit_rpm, p.monthly_quota, p.allowed_endpoints
    FROM data_api_keys k
    JOIN data_api_plans p ON p.slug = k.plan_slug
    WHERE k.token_id = ${tokenId}
    LIMIT 1
  `;
  return row ?? null;
}

export async function consumeDataApiQuota(
  tokenId: number,
  endpoint: string,
  monthlyQuota: number,
  now = new Date(),
): Promise<{ allowed: boolean; used: number; limit: number; remaining: number; resetSeconds: number }> {
  const { today, monthStart, nextMonthResetSeconds } = utcMonthBounds(now);
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${tokenId})`;
    const [row] = await tx<Array<{ used: string }>>`
      SELECT COALESCE(SUM(request_count), 0)::bigint::text AS used
      FROM data_api_usage_daily
      WHERE token_id = ${tokenId} AND day >= ${monthStart}::date
    `;
    const used = Number(row?.used ?? 0);
    if (used >= monthlyQuota) {
      return {
        allowed: false,
        used,
        limit: monthlyQuota,
        remaining: 0,
        resetSeconds: nextMonthResetSeconds,
      };
    }
    await tx`
      INSERT INTO data_api_usage_daily (token_id, day, endpoint, request_count, error_count)
      VALUES (${tokenId}, ${today}::date, ${endpoint}, 1, 0)
      ON CONFLICT (token_id, day, endpoint) DO UPDATE SET
        request_count = data_api_usage_daily.request_count + 1
    `;
    const nextUsed = used + 1;
    return {
      allowed: true,
      used: nextUsed,
      limit: monthlyQuota,
      remaining: Math.max(0, monthlyQuota - nextUsed),
      resetSeconds: nextMonthResetSeconds,
    };
  });
}

export async function recordDataApiUsage(tokenId: number, endpoint: string, isError = false, now = new Date()): Promise<void> {
  const { today } = utcMonthBounds(now);
  await sql`
    INSERT INTO data_api_usage_daily (token_id, day, endpoint, request_count, error_count)
    VALUES (${tokenId}, ${today}::date, ${endpoint}, 1, ${isError ? 1 : 0})
    ON CONFLICT (token_id, day, endpoint) DO UPDATE SET
      request_count = data_api_usage_daily.request_count + 1,
      error_count = data_api_usage_daily.error_count + ${isError ? 1 : 0}
  `;
}

export async function recordDataApiError(tokenId: number, endpoint: string, now = new Date()): Promise<void> {
  const { today } = utcMonthBounds(now);
  await sql`
    INSERT INTO data_api_usage_daily (token_id, day, endpoint, request_count, error_count)
    VALUES (${tokenId}, ${today}::date, ${endpoint}, 0, 1)
    ON CONFLICT (token_id, day, endpoint) DO UPDATE SET
      error_count = data_api_usage_daily.error_count + 1
  `;
}

export async function getTokenUsageSummary(tokenId: number, binding: DataApiKeyBinding, now = new Date()) {
  const { monthStart } = utcMonthBounds(now);
  const byEndpoint = await sql<Array<{ endpoint: string; requests: string; errors: string }>>`
    SELECT endpoint, SUM(request_count)::bigint::text AS requests, SUM(error_count)::bigint::text AS errors
    FROM data_api_usage_daily
    WHERE token_id = ${tokenId} AND day >= ${monthStart}::date
    GROUP BY endpoint
    ORDER BY endpoint ASC
  `;
  const usedMonth = byEndpoint.reduce((acc, r) => acc + Number(r.requests), 0);
  return {
    plan: binding.plan_slug,
    orgName: binding.org_name,
    rateLimitRpm: binding.rate_limit_rpm,
    monthlyQuota: binding.monthly_quota,
    usedMonth,
    remainingMonth: Math.max(0, binding.monthly_quota - usedMonth),
    monthStartUtc: monthStart,
    byEndpoint: byEndpoint.map((r) => ({
      endpoint: r.endpoint,
      requests: Number(r.requests),
      errors: Number(r.errors),
    })),
  };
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
  try {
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
    `;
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
  } catch (err) {
    if ((err as { code?: string })?.code === "42P01") return { indices: [] };
    throw err;
  }
}

export async function queryDataCountries() {
  try {
    const rows = await sql<Array<{ code: string; name: string; region: string; currency: string; signal_count: number }>>`
      SELECT c.code, c.name, c.region, c.currency, count(cat.article_id)::int AS signal_count
      FROM countries c
      LEFT JOIN country_article_tags cat ON cat.country_code = c.code
      WHERE c.active_flag = true
      GROUP BY c.code, c.name, c.region, c.currency
      ORDER BY signal_count DESC, c.code ASC
    `;
    return { countries: rows };
  } catch (err) {
    if ((err as { code?: string })?.code === "42P01") return { countries: [] };
    throw err;
  }
}
