import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
      "modules/industry-intelligence/web/industries.tsx",
      "modules/industry-intelligence/web/industry-detail.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      assert.equal(src.includes("useLocale("), false, `${rel} must use useUiLocale(), not useLocale()`);
    }
  });

  it("never uses tc() (useContentT) for Source/Topics/Tags/story UI labels", () => {
    for (const rel of ["apps/web/app/routes/item.tsx", "apps/web/app/routes/story.tsx"]) {
      const src = readFileSync(path.join(ROOT, rel), "utf8");
      assert.equal(/\btc\s*\(/.test(src), false, `${rel} must use t() (useT()), not tc() (useContentT)`);
    }
  });

  it("renders English share posters on SITE.locale === 'en' even on /og/posters/:file", () => {
    const og = readFileSync(path.join(ROOT, "apps/api/src/routes/og.ts"), "utf8");
    assert.ok(og.includes('en || SITE.locale === "en" ? "en" : lang'), "og.ts must honor SITE.locale === 'en' for posters");
  });

  it("posterText() emits zero Chinese characters when lang is 'en'", async () => {
    const { posterText } = await import("@aihot/backend/media/poster");
    const pt = posterText({
      url: "https://career.artanovskaya.com/items/test",
      kicker: "Policy",
      title: "UK Government Launches Consultation on Non-Compete Clauses",
      summary: "The UK government opened a consultation on restrictive covenants.",
      source: "Personnel Today",
      date: "2026-12-20",
      score: 52,
      lang: "en",
    });
    const combined = [pt.kicker, pt.title, pt.summary ?? "", pt.source, pt.score ?? "", pt.scan, pt.read, pt.footer].join(" ");
    assert.equal(/[\u4e00-\u9fff]/.test(combined), false, `Chinese leaked into English posterText: ${combined}`);
    assert.equal(pt.scan, "Scan to read");
    assert.equal(pt.source, "Source: Personnel Today");
  });

  it("feedback API route contains zero hardcoded Chinese strings", () => {
    const src = readFileSync(path.join(ROOT, "apps/api/src/routes/feedback.ts"), "utf8");
    const cjk = src
      .split("\n")
      .map((line, i) => ({ line: line.trim(), num: i + 1 }))
      .filter(({ line }) => !line.startsWith("//") && /[\u4e00-\u9fff]/.test(line));
    assert.deepEqual(cjk, [], `Found Chinese literals in feedback.ts:\n${cjk.map((c) => `  +${c.num}: ${c.line}`).join("\n")}`);
  });

  it("root RSS link honors SITE.locale === 'en' and report windowPoint() guards Chinese date format", () => {
    const root = readFileSync(path.join(ROOT, "apps/web/app/root.tsx"), "utf8");
    assert.ok(root.includes('SITE.locale === "en"'), "root.tsx must honor SITE.locale === 'en' for RSS alternate link title");

    const compose = readFileSync(path.join(ROOT, "packages/backend/src/reports/compose.ts"), "utf8");
    const fnStart = compose.indexOf("function windowPoint(");
    assert.ok(fnStart >= 0, "windowPoint() must exist in compose.ts");
    const fnBody = compose.slice(fnStart, compose.indexOf("}", fnStart) + 1);
    assert.ok(fnBody.includes('SITE.locale.startsWith("en")'), "windowPoint() must format English dates when SITE.locale is en");
  });

  it("IntelligenceHero reads real /api/indices fields (name, latest.value, latest.delta_7d) and never uses name_en or latest_score", () => {
    const hero = readFileSync(path.join(ROOT, "apps/web/app/features/feed/IntelligenceHero.tsx"), "utf8");
    assert.ok(hero.includes("idx.name"), "IntelligenceHero must read idx.name");
    assert.ok(hero.includes("idx.latest?.value"), "IntelligenceHero must read idx.latest?.value");
    assert.ok(hero.includes("idx.latest?.delta_7d"), "IntelligenceHero must read idx.latest?.delta_7d");
    assert.equal(hero.includes("name_en"), false, "IntelligenceHero must not reference name_en");
    assert.equal(hero.includes("latest_score"), false, "IntelligenceHero must not reference latest_score");
  });

  it("contains zero non-comment Chinese literals across backend/api outside the documented dual-lang/regex allowlist", () => {
    const ALLOWED_DUAL_LANG_OR_REGEX_FILES = new Set([
      // Dual-language (zh/en) public API & publication surfaces
      "apps/api/src/routes/agent.ts",
      "apps/api/src/routes/mcp.ts",
      "apps/api/src/routes/og.ts",
      "packages/backend/src/media/poster.ts",
      "packages/backend/src/publication/agent.ts",
      "packages/backend/src/publication/detail.ts",
      "packages/backend/src/publication/english.ts",
      "packages/backend/src/publication/feeds.ts",
      "packages/backend/src/publication/llms.ts",
      "packages/backend/src/publication/og.ts",
      // Intentional CJK detection / boilerplate / date / billing-error regexes
      "packages/backend/src/content/sanitize.ts",
      "packages/backend/src/events/selection-value.ts",
      "packages/backend/src/events/signature.ts",
      "packages/backend/src/lib/text.ts",
      "packages/backend/src/providers/receipts.ts",
      "packages/backend/src/sources/dates.ts",
      "packages/backend/src/sources/rss.ts",
      "packages/backend/src/sources/web-list.ts",
      // Chinese-base editorial prompts, report composition, and X-post ingestion markers
      "packages/backend/src/content/posts.ts",
      "packages/backend/src/editorial/analyze.ts",
      "packages/backend/src/editorial/english.ts",
      "packages/backend/src/editorial/input.ts",
      "packages/backend/src/editorial/wording.ts",
      "packages/backend/src/editorial/writing.ts",
      "packages/backend/src/events/digest.ts",
      "packages/backend/src/events/relate.ts",
      "packages/backend/src/reports/compose.ts",
      "packages/backend/src/reports/correct.ts",
      "packages/backend/src/reports/edition.ts",
      "packages/backend/src/sources/x.ts",
    ]);

    function walkTs(dir: string): string[] {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTs(full));
        else if (entry.name.endsWith(".ts")) out.push(full);
      }
      return out;
    }

    function nonCommentCjkLines(src: string): number[] {
      const lines = src.split("\n");
      const hits: number[] = [];
      let inBlockComment = false;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        let stripped = "";
        let j = 0;
        while (j < line.length) {
          if (inBlockComment) {
            if (line[j] === "*" && line[j + 1] === "/") {
              inBlockComment = false;
              j += 2;
              continue;
            }
            j++;
          } else {
            if (line[j] === "/" && line[j + 1] === "*") {
              inBlockComment = true;
              j += 2;
              continue;
            }
            if (line[j] === "/" && line[j + 1] === "/") break;
            stripped += line[j++];
          }
        }
        if (/[\u4e00-\u9fff]/.test(stripped)) hits.push(i + 1);
      }
      return hits;
    }

    const roots = [path.join(ROOT, "packages/backend/src"), path.join(ROOT, "apps/api/src")];
    const files = roots.flatMap(walkTs).sort();
    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      if (ALLOWED_DUAL_LANG_OR_REGEX_FILES.has(rel)) continue;
      const hits = nonCommentCjkLines(readFileSync(file, "utf8"));
      if (hits.length) violations.push(`${rel} (lines ${hits.join(", ")})`);
    }
    assert.deepEqual(
      violations,
      [],
      `Unexpected non-comment Chinese literals outside ALLOWED_DUAL_LANG_OR_REGEX_FILES:\n${violations.join("\n")}`,
    );

    const receiptsSrc = readFileSync(path.join(ROOT, "packages/backend/src/providers/receipts.ts"), "utf8");
    const autoReleaseLine = receiptsSrc.split("\n").find((l) => l.includes("AUTO_RELEASE_NOTE =")) ?? "";
    assert.equal(/[\u4e00-\u9fff]/.test(autoReleaseLine), false, "AUTO_RELEASE_NOTE must be English");
  });
});
