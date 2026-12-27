import assert from "node:assert/strict";
import { test } from "node:test";
import { detectIndustriesFromText, INDUSTRY_SEED } from "../backend/industries.ts";

test("industry-intelligence: detects tech, finance, healthcare, and returns empty for unrelated text", () => {
  assert.equal(INDUSTRY_SEED.length, 8);
  const tech = detectIndustriesFromText("Major AI cloud company expands engineering hiring");
  assert.ok(tech.some((m) => m.slug === "tech"));
  assert.equal(tech[0]?.confidence, 0.9);

  const fin = detectIndustriesFromText("Wall Street bank adjusts bonus pool", "Investment banking outlook");
  assert.ok(fin.some((m) => m.slug === "finance"));

  const health = detectIndustriesFromText("Hospital network boosts nursing pay");
  assert.ok(health.some((m) => m.slug === "healthcare"));

  const none = detectIndustriesFromText("Holiday recipe ideas for weekend dinners");
  assert.deepEqual(none, []);

  const fromSource = detectIndustriesFromText("Quarterly hiring report released", "", [], ["country:SG", "industry:finance"]);
  assert.deepEqual(fromSource.map((m) => m.slug), ["finance"]);
});
