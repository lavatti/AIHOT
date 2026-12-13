#!/usr/bin/env node
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === "build" || entry === ".react-router") continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const ruSource = readFileSync("packages/contracts/src/ui-ru.ts", "utf8");
const ruKeys = new Set([...ruSource.matchAll(/^\s*"([^"]+)":\s*"/gm)].map((m) => m[1]));

const callRe = /\bt\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\)/g;
const catalog = new Map();

for (const file of walk("apps/web/app")) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(callRe)) {
    const [, zh, en] = m;
    if (!catalog.has(en)) {
      catalog.set(en, { en, zh, ru: ruKeys.has(en), files: [file] });
    } else {
      const entry = catalog.get(en);
      if (!entry.files.includes(file)) entry.files.push(file);
    }
  }
}

const entries = [...catalog.values()];
const covered = entries.filter((e) => e.ru).length;
const report = {
  generatedAt: new Date().toISOString(),
  totalUniqueStaticKeys: entries.length,
  ruCovered: covered,
  ruMissing: entries.length - covered,
  coveragePercent: entries.length ? Math.round((covered / entries.length) * 100) : 100,
  missingKeys: entries.filter((e) => !e.ru).map((e) => ({ en: e.en, zh: e.zh, files: e.files })),
};

writeFileSync("_bmad-output/i18n-catalog.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  totalUniqueStaticKeys: report.totalUniqueStaticKeys,
  ruCovered: report.ruCovered,
  ruMissing: report.ruMissing,
  coveragePercent: report.coveragePercent,
}, null, 2));
