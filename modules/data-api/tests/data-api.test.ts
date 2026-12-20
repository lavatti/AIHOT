import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { buildApp } from "../../../apps/api/src/app.ts";
import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { AdminService } from "@aihot/backend/admin/service";
import { closeDb, sql } from "@aihot/backend/db";
import { createServiceToken } from "@aihot/backend/admin/tokens";
import type { Principal } from "@aihot/contracts/admin";
import { clearRpmBuckets, ensureDataApiPlans } from "../backend/service.ts";

const HUMAN: Principal = {
  actor: "admin:data-api-test",
  actorType: "human",
  role: "super_admin",
  scopes: ["*"],
  tenantScope: null,
};

after(async () => {
  await closeDb();
});

test("data-api: HTTP auth/scope enforcement, RPM, atomic concurrent monthly quota, and AdminService", async () => {
  clearRpmBuckets();
  installModules(SERVER_MODULES);
  await ensureDataApiPlans();
  const app = await buildApp();
  await app.ready();

  try {
    // 1. Unauthenticated -> 401
    const unauth = await app.inject({ method: "GET", url: "/api/data/v1/signals" });
    assert.equal(unauth.statusCode, 401);
    assert.equal(unauth.headers["cache-control"], "no-store");

    // 2. Token without data:read scope -> 403
    const wrongScope = await createServiceToken({
      actorLabel: `wrong-scope-${randomUUID().slice(0, 8)}`,
      scopes: ["config:read"],
    }, HUMAN);
    const rWrong = await app.inject({
      method: "GET",
      url: "/api/data/v1/signals",
      headers: { authorization: `Bearer ${wrongScope.plaintextToken}` },
    });
    assert.equal(rWrong.statusCode, 403);

    // 3. Token with data:read but unbound to data_api_keys -> 403
    const unbound = await createServiceToken({
      actorLabel: `unbound-${randomUUID().slice(0, 8)}`,
      scopes: ["data:read"],
    }, HUMAN);
    const rUnbound = await app.inject({
      method: "GET",
      url: "/api/data/v1/signals",
      headers: { authorization: `Bearer ${unbound.plaintextToken}` },
    });
    assert.equal(rUnbound.statusCode, 403);

    // 4. Create strict plan for concurrency test (monthly_quota = 3, rpm = 100)
    const quotaPlanSlug = `quota-test-${randomUUID().slice(0, 6)}`;
    await sql`
      INSERT INTO data_api_plans (slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints)
      VALUES (${quotaPlanSlug}, 'Quota Test Plan', 100, 3, ARRAY['/api/data/v1/signals', '/api/data/v1/indices', '/api/data/v1/countries'])
    `;

    const createdKey = await AdminService.createDataApiKey(HUMAN, {
      actorLabel: `burst-${randomUUID().slice(0, 8)}`,
      orgName: "Burst Test Org",
      planSlug: quotaPlanSlug,
      ttlDays: 30,
      reason: "Test concurrent monthly quota",
    });

    // Fire 10 concurrent requests against monthly_quota = 3
    const burstResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        app.inject({
          method: "GET",
          url: "/api/data/v1/signals?limit=5",
          headers: { authorization: `Bearer ${createdKey.plaintextToken}` },
        })),
    );
    const okCount = burstResults.filter((r) => r.statusCode === 200).length;
    const limitedCount = burstResults.filter((r) => r.statusCode === 429).length;
    assert.equal(okCount, 3, `Expected exactly 3 succeeded requests under monthly_quota=3, got ${okCount}`);
    assert.equal(limitedCount, 7, `Expected 7 quota_exceeded 429 responses, got ${limitedCount}`);
    const sample429 = burstResults.find((r) => r.statusCode === 429)!;
    assert.ok(Number(sample429.headers["retry-after"]) > 0);
    assert.equal(sample429.json().error, "quota_exceeded");

    // 5. Usage endpoint still works and reports 3 used / 0 remaining
    const usageRes = await app.inject({
      method: "GET",
      url: "/api/data/v1/usage",
      headers: { authorization: `Bearer ${createdKey.plaintextToken}` },
    });
    assert.equal(usageRes.statusCode, 200);
    assert.equal(usageRes.json().usedMonth, 3);
    assert.equal(usageRes.json().remainingMonth, 0);

    // 6. RPM enforcement test (rpm = 2, monthly_quota = 100)
    const rpmPlanSlug = `rpm-test-${randomUUID().slice(0, 6)}`;
    await sql`
      INSERT INTO data_api_plans (slug, name, rate_limit_rpm, monthly_quota, allowed_endpoints)
      VALUES (${rpmPlanSlug}, 'RPM Test Plan', 2, 100, ARRAY['/api/data/v1/signals'])
    `;
    const rpmKey = await AdminService.createDataApiKey(HUMAN, {
      actorLabel: `rpm-${randomUUID().slice(0, 8)}`,
      planSlug: rpmPlanSlug,
      reason: "Test RPM",
    });
    const rpm1 = await app.inject({ method: "GET", url: "/api/data/v1/signals", headers: { authorization: `Bearer ${rpmKey.plaintextToken}` } });
    const rpm2 = await app.inject({ method: "GET", url: "/api/data/v1/signals", headers: { authorization: `Bearer ${rpmKey.plaintextToken}` } });
    const rpm3 = await app.inject({ method: "GET", url: "/api/data/v1/signals", headers: { authorization: `Bearer ${rpmKey.plaintextToken}` } });
    assert.equal(rpm1.statusCode, 200);
    assert.equal(rpm2.statusCode, 200);
    assert.equal(rpm3.statusCode, 429);
    assert.equal(rpm3.json().error, "rate_limit_exceeded");

    // 7. AdminService pause key -> 403, update plan -> audited
    await AdminService.updateDataApiKey(HUMAN, rpmKey.token.id, { enabled: false, reason: "Pause test key" });
    clearRpmBuckets();
    const pausedRes = await app.inject({ method: "GET", url: "/api/data/v1/signals", headers: { authorization: `Bearer ${rpmKey.plaintextToken}` } });
    assert.equal(pausedRes.statusCode, 403);

    await AdminService.updateDataApiPlan(HUMAN, rpmPlanSlug, { rate_limit_rpm: 10, monthly_quota: 500, reason: "Bump limits" });
    const overview = await AdminService.dataApiOverview(HUMAN);
    assert.ok(overview.plans.some((p) => p.slug === rpmPlanSlug && p.rate_limit_rpm === 10 && p.monthly_quota === 500));
    assert.ok(overview.keys.some((k) => k.token_id === createdKey.token.id && k.used_month === 3));
  } finally {
    clearRpmBuckets();
    await app.close();
  }
});
