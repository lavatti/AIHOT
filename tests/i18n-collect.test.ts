// Collector gate: scripts/i18n-collect.mjs parses every source file (AST, not regex) and finds every t/tc/L pair,
// dynamic call and hardcoded CJK literal. This test fails when a new untranslated key or new hardcoded Chinese appears.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { RU_ALL, RU_SOURCES } from "../packages/contracts/src/locales/ru-all.ts";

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
  assert.equal(report.hardcoded.filter((h: any) => h.surface === "admin").length, 0, "admin surface must have 0 hardcoded CJK");
});

test("RU_SOURCES has zero conflicting duplicate keys and RU_ALL covers every catalog key", () => {
  const seen = new Map<string, { src: string; val: string }>();
  const conflicts: string[] = [];
  for (const [src, dict] of Object.entries(RU_SOURCES)) {
    for (const [k, v] of Object.entries(dict)) {
      const prev = seen.get(k);
      if (prev && prev.val !== v) conflicts.push(`${k}: ${prev.src}="${prev.val}" vs ${src}="${v}"`);
      else if (!prev) seen.set(k, { src, val: v });
    }
  }
  assert.deepEqual(conflicts, [], "Conflicting RU dictionary keys:\n" + conflicts.join("\n"));
  const report = collect();
  const missingFromRuntime = report.pairs
    .filter((p: any) => /\p{L}/u.test(p.en) && !/[[\]@]|^\/|^[a-z]{2}-[A-Z]{2}$/.test(p.en) && !Object.hasOwn(RU_ALL, p.en))
    .map((p: any) => p.en);
  assert.deepEqual(missingFromRuntime, [], "Catalog keys missing from RU_ALL");

  const ph = (s: string) => [...s.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
  const placeholderMismatch: string[] = [];
  for (const [en, ru] of Object.entries(RU_ALL)) {
    const expected = ph(en);
    const actual = ph(ru);
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
      placeholderMismatch.push(`${en}: expected {${expected.join(",")}}, got {${actual.join(",")}} in "${ru}"`);
    }
  }
  assert.deepEqual(placeholderMismatch, [], "Placeholder mismatch in RU_ALL:\n" + placeholderMismatch.join("\n"));
});
