import assert from "node:assert/strict";
import test from "node:test";
import { aggregateLeaderboards, classifyCompanySignal } from "../backend/tracker.ts";

test("company-tracker: classifies hiring, layoffs, rto, and neutral accurately", () => {
  assert.equal(classifyCompanySignal("Amazon announces layoffs impacting 2,000 roles"), "layoffs");
  assert.equal(classifyCompanySignal("Oracle implements hiring freeze and cuts staff across cloud"), "layoffs");
  assert.equal(classifyCompanySignal("Google enforces return-to-office mandate three days a week"), "rto");
  assert.equal(classifyCompanySignal("JPMorgan tightens hybrid mandate and on-site requirement"), "rto");
  assert.equal(classifyCompanySignal("Microsoft expanding team with 500 new roles in AI"), "hiring");
  assert.equal(classifyCompanySignal("Deloitte announces 300 job postings and apprenticeships"), "hiring");
  assert.equal(classifyCompanySignal("Quarterly earnings beat expectations"), "neutral");
});

test("company-tracker: aggregates company leaderboards and skills share percentages", () => {
  const res = aggregateLeaderboards([
    { article_id: "a1", title: "Amazon hiring AI engineers", summary: "Generative AI recruiting push", tags: [], timeline_at: "2026-12-26T00:00:00Z" },
    { article_id: "a2", title: "Amazon RTO policy update", summary: "Five days in office mandate", tags: [], timeline_at: "2026-12-25T00:00:00Z" },
    { article_id: "a3", title: "Meta announces layoffs in recruiting", summary: "Automation replaces sourcing workflows", tags: [], timeline_at: "2026-12-24T00:00:00Z" },
  ]);

  const amazon = res.companies.find((c) => c.id === "amazon");
  assert.ok(amazon);
  assert.equal(amazon.totalSignals, 2);
  assert.equal(amazon.hiringCount, 1);
  assert.equal(amazon.rtoCount, 1);
  assert.equal(amazon.netMomentum, 1);

  const meta = res.companies.find((c) => c.id === "meta");
  assert.ok(meta);
  assert.equal(meta.layoffCount, 1);
  assert.equal(meta.dominantSignal, "layoffs");

  assert.ok(res.skills.some((s) => s.id === "automation"));
  assert.ok(res.skills.some((s) => s.id === "rto"));
});
