// The interface language (UI Locale) is for labels only: an interface translation (t(…) or a variable bound to
// useT()) must not reach a request, a URL or a cache key. The content locale (the address) does reach them, by
// design, and is not checked here. The check runs on every web file and on a sample that must be flagged, so a
// detector that stops seeing requests fails too.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parse } from "@babel/parser";
import { sourceFiles } from "./source-checks.ts";

const root = path.resolve(import.meta.dirname, "..");
/** Calls that build a request, a URL, a cache key or a navigation. */
const SINK = /api|fetch|cache|key|path|url|href|link|navigate/i;

type Node = { type: string; [key: string]: any };

function walk(node: Node | null | undefined, visit: (n: Node) => void) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === "loc" || key === "start" || key === "end" || key === "extra") continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((v) => walk(v, visit));
    else if (value && typeof value === "object") walk(value, visit);
  }
}

function calleeName(node: Node): string {
  const callee = node.callee;
  if (callee?.type === "Identifier") return callee.name;
  if (callee?.type === "MemberExpression" && callee.property?.type === "Identifier") return callee.property.name;
  return "";
}

/** Interface translations that reach a request-building call in one file, as "file:line call(…)" descriptions. */
export function uiTextReachesRequests(file: string, source: string): string[] {
  const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const uiNames = new Set<string>();
  walk(ast.program as Node, (n) => {
    if (n.type === "VariableDeclarator" && n.id?.type === "Identifier" && n.init?.type === "CallExpression" && calleeName(n.init) === "useT") {
      uiNames.add(n.id.name);
    }
  });
  const isUi = (n: Node) =>
    (n.type === "CallExpression" && uiNames.has(calleeName(n))) || (n.type === "Identifier" && uiNames.has(n.name));
  const hits = new Set<string>();
  walk(ast.program as Node, (n) => {
    if (n.type !== "CallExpression") return;
    const name = calleeName(n);
    if (!name || !SINK.test(name)) return;
    for (const arg of n.arguments as Node[]) {
      walk(arg, (m) => {
        if (isUi(m)) hits.add(`${file}:${n.loc.start.line} ${name}(…) receives an interface translation`);
      });
    }
  });
  return [...hits];
}

test("interface translations never reach a request, a URL or a cache key", () => {
  const files = sourceFiles("apps/web/app", "modules", "site").filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  assert.ok(files.length > 100, "the web sources are found");
  const hits = files.flatMap((f) => uiTextReachesRequests(f, readFileSync(path.join(root, f), "utf8")));
  assert.deepEqual(hits, [], hits.join("\n"));
});

test("the detector flags an interface translation that reaches a request (positive control)", () => {
  const sample = 'const t = useT(); navigate(t("返回", "Back")); fetch(apiIn(`/x/${t("a", "b")}`));';
  const hits = uiTextReachesRequests("sample.tsx", sample);
  assert.equal(hits.length, 3, hits.join("\n"));
});
