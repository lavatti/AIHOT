import type { AdminDataApiKeyRow, AdminDataApiOverview, AdminDataApiPlan, BeforeJson, Principal } from "@aihot/contracts/admin";
import { audit } from "../audit.ts";
import { sql } from "../db.ts";
import { ValidationError } from "./principal.ts";
import { createServiceToken } from "./tokens.ts";

const DEFAULT_PLANS: readonly AdminDataApiPlan[] = [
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

async function ensurePlansSeeded(): Promise<void> {
  for (const p of DEFAULT_PLANS) {
    await sql`
      INSERT INTO data_api_plans (slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints)
      VALUES (${p.slug}, ${p.name}, ${p.rate_limit_rpm}, ${p.monthly_quota}, ${p.allowed_endpoints})
      ON CONFLICT (slug) DO NOTHING
    `;
  }
}

function currentMonthStartUtc(): string {
  return `${new Date().toISOString().slice(0, 7)}-01`;
}

export async function listDataApiOverview(): Promise<BeforeJson<AdminDataApiOverview>> {
  await ensurePlansSeeded();
  const monthStart = currentMonthStartUtc();

  const [plans, keys, usageByEndpoint] = await Promise.all([
    sql<AdminDataApiPlan[]>`
      SELECT slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints
      FROM data_api_plans
      ORDER BY rate_limit_rpm ASC
    `,
    sql<Array<Omit<BeforeJson<AdminDataApiKeyRow>, "used_month" | "errors_month"> & { used_month: string; errors_month: string }>>`
      SELECT
        k.token_id::int AS token_id,
        st.actor_label,
        st.token_prefix,
        k.plan_slug,
        k.org_name,
        k.enabled,
        st.expires_at,
        st.revoked_at,
        st.last_used_at,
        COALESCE(u.req_sum, 0)::bigint::text AS used_month,
        COALESCE(u.err_sum, 0)::bigint::text AS errors_month,
        k.updated_by,
        k.updated_at
      FROM data_api_keys k
      JOIN service_tokens st ON st.id = k.token_id
      LEFT JOIN (
        SELECT token_id, SUM(request_count) AS req_sum, SUM(error_count) AS err_sum
        FROM data_api_usage_daily
        WHERE day >= ${monthStart}::date
        GROUP BY token_id
      ) u ON u.token_id = k.token_id
      ORDER BY k.updated_at DESC, k.token_id DESC
    `,
    sql<Array<{ endpoint: string; requests_month: string; errors_month: string }>>`
      SELECT endpoint, SUM(request_count)::bigint::text AS requests_month, SUM(error_count)::bigint::text AS errors_month
      FROM data_api_usage_daily
      WHERE day >= ${monthStart}::date
      GROUP BY endpoint
      ORDER BY endpoint ASC
    `,
  ]);

  return {
    plans,
    keys: keys.map((k) => ({
      ...k,
      used_month: Number(k.used_month),
      errors_month: Number(k.errors_month),
    })),
    usageByEndpoint: usageByEndpoint.map((u) => ({
      endpoint: u.endpoint,
      requests_month: Number(u.requests_month),
      errors_month: Number(u.errors_month),
    })),
  };
}

export async function createDataApiKey(
  input: { actorLabel: string; orgName?: string; planSlug: string; ttlDays?: number; reason?: string },
  principal: Principal,
  requestId?: string,
) {
  await ensurePlansSeeded();
  const [plan] = await sql<AdminDataApiPlan[]>`
    SELECT slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints
    FROM data_api_plans WHERE slug = ${input.planSlug} LIMIT 1
  `;
  if (!plan) throw new ValidationError(`Unknown Data API plan '${input.planSlug}'`);

  const created = await createServiceToken({
    actorLabel: input.actorLabel,
    role: "data_api_consumer",
    scopes: ["data:read"],
    ttlDays: input.ttlDays ?? 90,
    reason: input.reason ?? `Data API key (${plan.slug})`,
  }, principal, requestId);

  const orgName = (input.orgName ?? "").trim();
  await sql`
    INSERT INTO data_api_keys (token_id, plan_slug, org_name, enabled, updated_by, updated_at)
    VALUES (${created.token.id}, ${plan.slug}, ${orgName}, true, ${principal.actor}, now())
  `;
  await audit(principal.actor, "data_api.key_create", `data_api_key:${created.token.id}`, input.reason ?? "Created Data API key", null, {
    tokenId: created.token.id,
    actorLabel: created.token.actor_label,
    planSlug: plan.slug,
    orgName,
  }, { actorType: principal.actorType, requestId });

  return { token: created.token, plaintextToken: created.plaintextToken, planSlug: plan.slug, orgName };
}

export async function updateDataApiKey(
  tokenId: number,
  input: { planSlug?: string; orgName?: string; enabled?: boolean; reason: string },
  principal: Principal,
  requestId?: string,
) {
  if (!input.reason?.trim()) throw new ValidationError("reason is required");
  await ensurePlansSeeded();

  const [before] = await sql<Array<{ token_id: number; plan_slug: string; org_name: string; enabled: boolean }>>`
    SELECT token_id::int AS token_id, plan_slug, org_name, enabled
    FROM data_api_keys WHERE token_id = ${tokenId} LIMIT 1
  `;
  if (!before) return null;

  const nextPlan = input.planSlug ? input.planSlug.trim() : before.plan_slug;
  if (input.planSlug) {
    const [plan] = await sql`SELECT slug FROM data_api_plans WHERE slug = ${nextPlan} LIMIT 1`;
    if (!plan) throw new ValidationError(`Unknown Data API plan '${nextPlan}'`);
  }
  const nextOrg = input.orgName !== undefined ? input.orgName.trim() : before.org_name;
  const nextEnabled = input.enabled !== undefined ? Boolean(input.enabled) : before.enabled;

  const [after] = await sql<Array<{ token_id: number; plan_slug: string; org_name: string; enabled: boolean; updated_at: Date }>>`
    UPDATE data_api_keys
    SET plan_slug = ${nextPlan},
        org_name = ${nextOrg},
        enabled = ${nextEnabled},
        updated_by = ${principal.actor},
        updated_at = now()
    WHERE token_id = ${tokenId}
    RETURNING token_id::int AS token_id, plan_slug, org_name, enabled, updated_at
  `;
  await audit(principal.actor, "data_api.key_update", `data_api_key:${tokenId}`, input.reason, before, after, {
    actorType: principal.actorType,
    requestId,
  });
  return after;
}

export async function updateDataApiPlan(
  slug: string,
  input: { name?: string; rate_limit_rpm?: number; monthly_quota?: number; allowed_endpoints?: string[]; reason: string },
  principal: Principal,
  requestId?: string,
): Promise<AdminDataApiPlan | null> {
  if (!input.reason?.trim()) throw new ValidationError("reason is required");
  await ensurePlansSeeded();

  const [before] = await sql<AdminDataApiPlan[]>`
    SELECT slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints
    FROM data_api_plans WHERE slug = ${slug} LIMIT 1
  `;
  if (!before) return null;

  const rpm = input.rate_limit_rpm !== undefined ? Math.trunc(Number(input.rate_limit_rpm)) : before.rate_limit_rpm;
  const quota = input.monthly_quota !== undefined ? Math.trunc(Number(input.monthly_quota)) : before.monthly_quota;
  if (!Number.isFinite(rpm) || rpm < 1 || rpm > 100_000) {
    throw new ValidationError("rate_limit_rpm must be an integer between 1 and 100000");
  }
  if (!Number.isFinite(quota) || quota < 1 || quota > 1_000_000_000) {
    throw new ValidationError("monthly_quota must be an integer between 1 and 1000000000");
  }
  const name = input.name !== undefined && input.name.trim() ? input.name.trim() : before.name;
  const endpoints = Array.isArray(input.allowed_endpoints) && input.allowed_endpoints.length > 0
    ? input.allowed_endpoints.map(String)
    : before.allowed_endpoints;

  const [after] = await sql<AdminDataApiPlan[]>`
    UPDATE data_api_plans
    SET name = ${name},
        rate_limit_rpm = ${rpm},
        monthly_quota = ${quota},
        allowed_endpoints = ${endpoints}
    WHERE slug = ${slug}
    RETURNING slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints
  `;
  await audit(principal.actor, "data_api.plan_update", `data_api_plan:${slug}`, input.reason, before, after, {
    actorType: principal.actorType,
    requestId,
  });
  return after;
}
