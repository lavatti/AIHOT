// Collector gate: scripts/i18n-collect.mjs parses every source file (AST, not regex) and finds every t/tc/L pair,
// dynamic call and hardcoded CJK literal. This test fails when a new untranslated key or new hardcoded Chinese appears.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function collect(): any {
  execFileSync("node", ["scripts/i18n-collect.mjs", "--check"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(readFileSync("_bmad-output/i18n-collect.json", "utf8"));
}

test("every static t(zh, en) pair has a Russian entry, and nothing exceeds the ratchet baseline", () => {
  const report = collect();
  assert.equal(report.summary.ruMissing, 0, "untranslated: " + report.pairs.filter((p: any) => !p.ru).map((p: any) => p.en).slice(0, 10).join(" | "));
});

test("the collector really sees what it claims: it finds known multi-line, fragment and hardcoded cases", () => {
  const report = collect();
  assert.ok(report.summary.uniquePairs > 400, "pair count looks too low: the parser is missing calls");
  assert.ok(report.fragmentCalls.length > 0, "JSX-fragment t() calls must be detected");
  assert.ok(report.hardcoded.some((h: any) => h.surface === "admin"), "hardcoded admin Chinese must be detected, not silently ignored");
});
