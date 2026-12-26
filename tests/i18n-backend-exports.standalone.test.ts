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
});
