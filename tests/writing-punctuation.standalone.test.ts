import assert from "node:assert/strict";
import { test } from "node:test";
import { compactAnswerFirstSummary, finalizeCopy } from "@aihot/backend/editorial/writing";
import { fitted } from "@aihot/backend/reports/compose";

test("compactAnswerFirstSummary preserves ASCII periods and decimals in English mode", () => {
  const multi = "UK active job postings dropped 10.9% to 1,591,797 in November 2026, with new vacancies falling 10.1% to 693. Employers turned more cautious ahead of Q4 hiring reviews across major sectors.";
  const compacted = compactAnswerFirstSummary(multi, 140, true);
  assert.equal(compacted, "UK active job postings dropped 10.9% to 1,591,797 in November 2026, with new vacancies falling 10.1% to 693.");
  assert.equal(compacted.includes("。"), false);

  const singleLong = "Employers across North America and Europe slowed white-collar hiring in November, while public-sector recruitment remained resilient across healthcare and education.";
  const cut = compactAnswerFirstSummary(singleLong, 120, true);
  assert.ok(cut.endsWith("."), `expected ASCII period, got: ${cut}`);
  assert.equal(cut.includes("。"), false);

  const zhSingle = "多家大型科技企业在第四季度放缓了白领岗位的校园招聘节奏，同时将更多预算转向自动化与内部转岗培训项目。";
  const zhCut = compactAnswerFirstSummary(zhSingle, 40, false);
  assert.ok(zhCut.endsWith("。"), `expected CJK period in zh mode, got: ${zhCut}`);
});

test("finalizeCopy never appends CJK period to English summaries under SITE.locale=en", () => {
  const longBody = "Employment growth moderated across major metro areas in Q4. ".repeat(20);
  const out = finalizeCopy(
    {
      sourceKind: "rss",
      title: "UK Hiring Slows",
      text: longBody,
      sourceName: "Personnel Today",
      publishedAt: new Date("2026-12-18T00:00:00Z"),
      discoveredAt: new Date("2026-12-18T01:00:00Z"),
    },
    {
      titleZh: "UK Hiring Slows in Q4。",
      summaryZh: "One in five UK employers expect to dismiss more staff within the first six months of employment than before。Employers paused expansion！",
    },
  );
  assert.equal(out.titleZh.includes("。"), false);
  assert.equal(out.summaryZh.includes("。"), false);
  assert.equal(out.summaryZh.includes("！"), false);
  assert.ok(out.summaryZh.endsWith("!"));
  assert.ok(out.summaryZh.includes("before. Employers"));
});

test("fitted splits English report prose on sentence-ending periods without breaking decimals", () => {
  const prose = "Hiring fell 10.9% in November. Wage growth held steady at 4.2%. Policy changes take effect in Q1.";
  assert.equal(fitted(prose, 65), "Hiring fell 10.9% in November. Wage growth held steady at 4.2%.");
});
