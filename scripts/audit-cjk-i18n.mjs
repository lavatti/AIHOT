#!/usr/bin/env node
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOTS = ["apps/web/app", "site", "industry", "packages/contracts/src"];
const CJK_RE = /[\u4e00-\u9fff]/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === "build" || entry === ".react-router") continue;
      walk(full, out);
    } else if (/\.(ts|tsx|json)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const findings = [];
const summary = {
  totalFilesScanned: 0,
  filesWithCjk: new Set(),
  byCategory: {
    "t-call": 0,
    "site-config": 0,
    "industry-pack": 0,
    "admin-hardcoded": 0,
    "public-hardcoded": 0,
    "contracts": 0,
  },
};

for (const root of ROOTS) {
  for (const file of walk(root)) {
    summary.totalFilesScanned++;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*") || trimmed.startsWith("{/*")) return;
      if (!CJK_RE.test(trimmed)) return;

      summary.filesWithCjk.add(file);
      let category = "public-hardcoded";
      if (file.startsWith("site/")) category = "site-config";
      else if (file.startsWith("industry/")) category = "industry-pack";
      else if (file.startsWith("packages/contracts/")) category = "contracts";
      else if (/\bt\s*\(/.test(trimmed) || /\bL\s*\(/.test(trimmed)) category = "t-call";
      else if (file.includes("/admin/") || file.includes("admin-login")) category = "admin-hardcoded";

      summary.byCategory[category]++;
      findings.push({
        file,
        line: idx + 1,
        category,
        snippet: trimmed.slice(0, 140),
      });
    });
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  totalFilesScanned: summary.totalFilesScanned,
  filesWithCjkCount: summary.filesWithCjk.size,
  totalCjkLines: findings.length,
  byCategory: summary.byCategory,
  findings,
};

mkdirSync("_bmad-output", { recursive: true });
writeFileSync("_bmad-output/i18n-cjk-full-audit.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  totalFilesScanned: report.totalFilesScanned,
  filesWithCjkCount: report.filesWithCjkCount,
  totalCjkLines: report.totalCjkLines,
  byCategory: report.byCategory,
}, null, 2));
