import test from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

test("CJK hardcoded line counts do not regress above baseline", () => {
  const out = execSync("node scripts/audit-cjk-i18n.mjs", { encoding: "utf8" });
  const stats = JSON.parse(out) as {
    byCategory: Record<string, number>;
  };

  assert.ok(stats.byCategory["public-hardcoded"] <= 150, `public-hardcoded regressed: ${stats.byCategory["public-hardcoded"]}`);
  assert.ok(stats.byCategory["site-config"] <= 122, `site-config regressed: ${stats.byCategory["site-config"]}`);
});
