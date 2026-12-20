import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PLANS } from "../backend/service.ts";

test("data-api: default plans cover signals, indices, and countries endpoints", () => {
  assert.ok(DEFAULT_PLANS.length >= 2);
  for (const plan of DEFAULT_PLANS) {
    assert.ok(plan.rate_limit_rpm > 0);
    assert.ok(plan.allowed_endpoints.includes("/api/data/v1/signals"));
    assert.ok(plan.allowed_endpoints.includes("/api/data/v1/indices"));
    assert.ok(plan.allowed_endpoints.includes("/api/data/v1/countries"));
  }
});
