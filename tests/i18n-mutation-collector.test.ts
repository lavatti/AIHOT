import assert from "node:assert/strict";
import { test } from "node:test";
import { fillParams } from "../packages/contracts/src/i18n.ts";
import { parse } from "@babel/parser";

test("fillParams leaves missing placeholders visible so tests catch them", () => {
  assert.equal(fillParams("Total {n} items", { n: 5 }), "Total 5 items");
  assert.equal(fillParams("Total {n} items", {}), "Total {n} items");
});

test("AST parser detects hardcoded CJK in JSX text and JSX attributes", () => {
  const sample = `export function Bad() { return <div title="测试标题">测试内容</div>; }`;
  const ast = parse(sample, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const cjk = /[\u3400-\u9fff]/;
  const found: string[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== "object") return;
    if ((n.type === "StringLiteral" || n.type === "JSXText") && cjk.test(n.value)) found.push(n.value);
    for (const k of Object.keys(n)) {
      if (k === "loc") continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") walk(v);
    }
  };
  walk(ast.program);
  assert.deepEqual(found, ["测试标题", "测试内容"]);
});
