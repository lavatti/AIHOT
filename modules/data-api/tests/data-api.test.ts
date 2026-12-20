import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { createServiceToken } from "@aihot/backend/admin/tokens";
import type { Principal } from "@aihot/contracts/admin";
import { ensureDataApiPlans, queryDataCountries, queryDataIndices, queryDataSignals, recordDataApiUsage } from "../backend/service.ts";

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

test("data-api: plans seed, queries return structured data, and usage meters per token", async () => {
  const plans = await ensureDataApiPlans();
  assert.ok(plans.some((p) => p.slug === "community"));

  const created = await createServiceToken({
    actorLabel: `data-client-${randomUUID().slice(0, 8)}`,
    scopes: ["config:read"],
  }, HUMAN);

  await recordDataApiUsage(created.token.id, "/api/data/v1/signals");
  await recordDataApiUsage(created.token.id, "/api/data/v1/signals");

  const [usage] = await sql<Array<{ request_count: string }>>`
    SELECT request_count::text AS request_count
    FROM data_api_usage_daily
    WHERE token_id = ${created.token.id} AND endpoint = '/api/data/v1/signals'
  `;
  assert.equal(Number(usage?.request_count), 2);

  const sig = await queryDataSignals({ limit: 5 });
  assert.ok(Array.isArray(sig.signals));
  const malformedSig = await queryDataSignals({ limit: Number("abc") });
  assert.ok(Array.isArray(malformedSig.signals));
  const idx = await queryDataIndices();
  assert.ok(Array.isArray(idx.indices));
  const ctry = await queryDataCountries();
  assert.ok(Array.isArray(ctry.countries));
});
