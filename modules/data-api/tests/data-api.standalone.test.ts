import assert from "node:assert/strict";
import test from "node:test";
import { checkRpmLimit, clearRpmBuckets, DEFAULT_PLANS, utcMonthBounds } from "../backend/service.ts";

test("data-api: default plans cover signals, indices, and countries endpoints", () => {
  assert.ok(DEFAULT_PLANS.length >= 2);
  for (const plan of DEFAULT_PLANS) {
    assert.ok(plan.rate_limit_rpm > 0);
    assert.ok(plan.allowed_endpoints.includes("/api/data/v1/signals"));
    assert.ok(plan.allowed_endpoints.includes("/api/data/v1/indices"));
    assert.ok(plan.allowed_endpoints.includes("/api/data/v1/countries"));
  }
});

test("data-api: checkRpmLimit enforces sliding 60s window and resets after 60s", () => {
  clearRpmBuckets();
  const base = 1_700_000_000_000;
  const r1 = checkRpmLimit(999, 2, base);
  const r2 = checkRpmLimit(999, 2, base + 100);
  const r3 = checkRpmLimit(999, 2, base + 200);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.resetSeconds >= 1);

  const afterReset = checkRpmLimit(999, 2, base + 60_001);
  assert.equal(afterReset.allowed, true);
  clearRpmBuckets();
});

test("data-api: utcMonthBounds computes monthStart and positive resetSeconds", () => {
  const b = utcMonthBounds(new Date("2026-12-20T12:00:00Z"));
  assert.equal(b.today, "2026-12-20");
  assert.equal(b.monthStart, "2026-12-01");
  assert.ok(b.nextMonthResetSeconds > 0);
});
