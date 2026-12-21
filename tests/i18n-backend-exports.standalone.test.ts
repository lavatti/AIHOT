import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");

describe("systemic CJK leak prevention across exports, posters, and module UI", () => {
  it("guards every Chinese label inside exportMarkdown() with isEn", () => {
    const src = readFileSync(path.join(ROOT, "packages/backend/src/publication/detail.ts"), "utf8");
    const fnStart = src.indexOf("export async function exportMarkdown(");
    assert.ok(fnStart >= 0, "exportMarkdown must exist");
    const fnBody = src.slice(fnStart);
    const unguarded = fnBody
      .split("\n")
      .map((line, i) => ({ line: line.trim(), num: i + 1 }))
      .filter(({ line }) => !line.startsWith("//") && /[\u4e00-\u9fff]/.test(line) && !line.includes("isEn ?") && !line.includes("isEn"));
    assert.deepEqual(
      unguarded,
      [],
      `Found unguarded Chinese literals in exportMarkdown:\n${unguarded.map((u) => `  +${u.num}: ${u.line}`).join("\n")}`,
    );
  });

  it("never uses useLocale() to select poster or research-report content language", () => {
    const files = [
      "apps/web/app/features/item/PosterSheet.tsx",
      "modules/research-reports/web/reports.tsx",
      "modules/research-reports/web/report-detail.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      assert.equal(src.includes("useLocale("), false, `${rel} must use useUiLocale(), not useLocale()`);
    }
  });
});
