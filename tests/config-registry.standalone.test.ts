import assert from "node:assert/strict";
import test from "node:test";
import { buildConfigDiff, validateConfigPayload } from "../packages/backend/src/admin/config-registry.ts";
import { exportConfigPayloadJson, getStaticConfigPayload, parseConfigPayloadJson } from "../packages/backend/src/site/registry.ts";

test("Stage 2C: static ConfigPayload validates cleanly and round-trips through JSON export/import", () => {
  const payload = getStaticConfigPayload();
  const report = validateConfigPayload(payload, []);
  assert.equal(report.valid, true, `Expected valid static payload, got errors: ${report.errors.join("; ")}`);
  const roundTripped = parseConfigPayloadJson(exportConfigPayloadJson(payload));
  assert.deepEqual(roundTripped, payload);
});

test("Stage 2C: validateConfigPayload rejects breaking category removal, invalid floors, and dangling synonyms", () => {
  const base = getStaticConfigPayload();
  const broken = structuredClone(base);
  broken.categories = broken.categories.slice(1);
  broken.selection.browseFloor = 80;
  broken.selection.understandFloor = 50;
  broken.tags.synonyms["bad_synonym"] = "NonExistentTag";

  const report = validateConfigPayload(broken, ["ai-models"]);
  assert.equal(report.valid, false);
  assert.ok(report.errors.some((e) => e.includes("Cannot remove active category key")));
  assert.ok(report.errors.some((e) => e.includes("browseFloor must be <=")));
  assert.ok(report.errors.some((e) => e.includes("unknown tag 'NonExistentTag'")));
});

test("Stage 2C: buildConfigDiff flags large threshold shifts with warnings", () => {
  const before = getStaticConfigPayload();
  const after = structuredClone(before);
  after.selection.thresholds.T2 = (after.selection.thresholds.T2 ?? 76) - 15;
  const { diff, warnings } = buildConfigDiff(before, after);
  assert.ok(diff.some((d) => d.path === "selection"));
  assert.ok(warnings.some((w) => w.includes("Threshold 'T2' shifted")));
});
