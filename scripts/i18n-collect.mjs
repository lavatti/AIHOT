#!/usr/bin/env node
// AST-based collector of every user-facing string source. Unlike regex scans it sees multi-line calls, template
// literals, JSX fragments, tc()/L() calls, and any CJK literal that is NOT the zh half of a bilingual pair.
// Output: _bmad-output/i18n-collect.json (machine-readable, file:line for every finding).
// Usage: node scripts/i18n-collect.mjs [--check]   (--check exits 1 when findings exceed the ratchet baseline)
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { parse } from "@babel/parser";
import { RU_ALL } from "../packages/contracts/src/locales/ru-all.ts";

const ROOTS = ["apps/web/app", "site", "industry", "packages/contracts/src"];
const CJK = /[\u3400-\u9fff\uff00-\uffef\u3000-\u303f]/;
const CALLEES = new Set(["t", "tc", "L", "tr"]);
const BASELINE_FILE = "tests/i18n-collect-baseline.json";

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (["node_modules", "build", ".react-router", "tests"].includes(entry)) continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.d\.ts$/.test(entry)) out.push(full);
  }
  return out;
}

const RU = RU_ALL;
// Keys with no words (separators, numbers) or that are CSS classes / locale ids are not translatable text.
const translatable = (en) => /\p{L}/u.test(en) && !/[\[\]@]|^\/|^[a-z]{2}-[A-Z]{2}$/.test(en);
const pairs = new Map(); // en -> {zh, ru, files:[file:line]}
const dynamicCalls = [];
const fragmentCalls = [];
const hardcoded = [];

function surface(file) {
  if (file.startsWith("apps/web/app/routes/admin") || file.startsWith("apps/web/app/features/admin")) return "admin";
  if (file.startsWith("apps/web/app")) return "public";
  if (file.startsWith("site/")) return "site-config";
  if (file.startsWith("industry/")) return "industry-pack";
  return "contracts";
}

const strOf = (n) => (n?.type === "StringLiteral" ? n.value : n?.type === "TemplateLiteral" && n.expressions.length === 0 ? n.quasis[0].value.cooked : null);
const isJsx = (n) => n?.type === "JSXFragment" || n?.type === "JSXElement";

for (const root of ROOTS) {
  for (const file of walk(root)) {
    const src = readFileSync(file, "utf8");
    const ast = parse(src, { sourceType: "module", plugins: ["typescript", "jsx"], errorRecovery: true });
    const covered = new Set(); // zh-half nodes of pairs
    const where = (n) => `${file}:${n.loc.start.line}`;
    const slice = (n, len = 80) => src.slice(n.start, n.end).slice(0, len);
    const visit = (n, ancestors) => {
      if (!n || typeof n.type !== "string") return;
      if (n.type === "CallExpression" && n.callee.type === "Identifier" && CALLEES.has(n.callee.name) && (n.arguments.length === 2 || n.arguments.length === 3)) {
        const [a, b] = n.arguments;
        const zh = strOf(a), en = strOf(b);
        covered.add(a);
        if (zh !== null && en !== null) {
          const e = pairs.get(en) ?? { en, zh, ru: RU[en] ?? null, sites: [], surfaces: new Set() };
          e.sites.push(where(n));
          e.surfaces.add(surface(file));
          pairs.set(en, e);
        } else if (isJsx(a) || isJsx(b)) {
          fragmentCalls.push({ at: where(n), zh: slice(a), en: slice(b), surface: surface(file) });
        } else {
          dynamicCalls.push({ at: where(n), code: slice(n, 100), surface: surface(file) });
        }
      }
      let literal = null;
      if (n.type === "StringLiteral") literal = n.value;
      else if (n.type === "TemplateElement") literal = n.value.cooked;
      else if (n.type === "JSXText") literal = n.value;
      if (literal && CJK.test(literal) && !covered.has(n) && !ancestors.some((x) => covered.has(x))) {
        hardcoded.push({ at: where(n), text: literal.trim().slice(0, 80), surface: surface(file) });
      }
      for (const k of Object.keys(n)) {
        if (k === "loc" || k === "leadingComments" || k === "trailingComments" || k === "innerComments") continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => visit(c, [...ancestors, n]));
        else if (v && typeof v === "object") visit(v, [...ancestors, n]);
      }
    };
    visit(ast.program, []);
  }
}

const entries = [...pairs.values()];
const missingRu = entries.filter((e) => translatable(e.en) && !e.ru);
const nonTranslatable = entries.filter((e) => !translatable(e.en)).map((e) => e.en);
const bySurface = (arr) => arr.reduce((m, x) => ((m[x.surface] = (m[x.surface] ?? 0) + 1), m), {});
const report = {
  generatedAt: new Date().toISOString(),
  summary: {
    uniquePairs: entries.length,
    ruCovered: entries.length - missingRu.length,
    ruMissing: missingRu.length,
    nonTranslatableKeys: nonTranslatable.length,
    ruCoveragePercent: entries.length ? Math.round(((entries.length - missingRu.length) / entries.length) * 1000) / 10 : 100,
    fragmentCalls: fragmentCalls.length,
    dynamicCalls: dynamicCalls.length,
    hardcodedCjk: hardcoded.length,
    hardcodedBySurface: bySurface(hardcoded),
  },
  pairs: entries.map((e) => ({ en: e.en, zh: e.zh, ru: e.ru, surfaces: [...e.surfaces], sites: e.sites })),
  fragmentCalls,
  dynamicCalls,
  hardcoded,
};
writeFileSync("_bmad-output/i18n-collect.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.summary, null, 2));

if (process.argv.includes("--check")) {
  const base = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, "utf8")) : null;
  if (!base) { console.error(`No baseline at ${BASELINE_FILE}`); process.exit(1); }
  const s = report.summary;
  const bad = [];
  if (s.hardcodedCjk > base.hardcodedCjk) bad.push(`hardcodedCjk ${s.hardcodedCjk} > baseline ${base.hardcodedCjk}`);
  if (s.ruMissing > base.ruMissing) bad.push(`ruMissing ${s.ruMissing} > baseline ${base.ruMissing}`);
  if (s.dynamicCalls > base.dynamicCalls) bad.push(`dynamicCalls ${s.dynamicCalls} > baseline ${base.dynamicCalls}`);
  if (base.fragmentCalls !== undefined && s.fragmentCalls > base.fragmentCalls) bad.push(`fragmentCalls ${s.fragmentCalls} > baseline ${base.fragmentCalls}`);
  if (bad.length) { console.error("i18n ratchet failed:\n  " + bad.join("\n  ")); process.exit(1); }
}
