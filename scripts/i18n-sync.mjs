#!/usr/bin/env node
// Syncs untranslated t(zh, en) pairs from AST collector output into packages/contracts/src/locales/lingo/en.json
// and prints any keys still missing from RU_ALL (ui-ru.ts / ui-ru-bulk.ts).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

execFileSync("node", ["scripts/i18n-collect.mjs"], { stdio: "inherit" });
const report = JSON.parse(readFileSync("_bmad-output/i18n-collect.json", "utf8"));
const isTranslatable = (en) => /\p{L}/u.test(en) && !/[[\]@]|^\/|^[a-z]{2}-[A-Z]{2}$/.test(en);
const missing = report.pairs.filter((p) => !p.ru && isTranslatable(p.en));

const lingoEnPath = "packages/contracts/src/locales/lingo/en.json";
const existing = existsSync(lingoEnPath) ? JSON.parse(readFileSync(lingoEnPath, "utf8")) : {};
const next = { ...existing };
let added = 0;
for (const pair of missing) {
  if (!(pair.en in next)) {
    next[pair.en] = pair.en;
    added++;
  }
}

if (added > 0) {
  writeFileSync(lingoEnPath, JSON.stringify(next, null, 2) + "\n");
}

console.log(JSON.stringify({
  uniquePairs: report.summary.uniquePairs,
  ruCovered: report.summary.ruCovered,
  ruMissing: missing.length,
  lingoEnAdded: added,
  missingKeys: missing.map((p) => ({ en: p.en, zh: p.zh, surfaces: p.surfaces })),
}, null, 2));

if (missing.length > 0 && process.argv.includes("--strict")) {
  process.exit(1);
}
