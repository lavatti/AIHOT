import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDeterministicBrief,
  EditorialBriefSchema,
  hasOnlyGroundedNumbers,
  inferAffectedGroups,
  inferConfidence,
  inferImpactLevel,
} from "../backend/schema.ts";

test("editorial-briefing: builds valid grounded briefing and strips CJK punctuation", () => {
  const brief = buildDeterministicBrief({
    articleId: "art-1",
    title: "UK Employers Prepare for Unfair Dismissal Reform。",
    summary: "One in five UK employers expect to dismiss more staff within six months of employment than before。 Smaller firms face the largest readiness gap！",
    reason: "Important compliance and hiring signal for UK HR teams ahead of Q1 implementation.",
    bodyText: "One in five UK employers expect to dismiss more staff within the first six months of employment than before.\n\nPreparation gaps around unfair dismissal reform are concentrated in smaller firms without dedicated HR counsel.",
    sourceName: "Personnel Today",
    score: 74,
    category: "industry",
    tags: ["Labour Policy"],
    selected: true,
  });

  const parsed = EditorialBriefSchema.safeParse(brief);
  assert.equal(parsed.success, true);
  assert.equal(brief.impactLevel, "high");
  assert.equal(brief.confidence, "reported");
  assert.equal(brief.executiveBrief.includes("。"), false);
  assert.equal(brief.executiveBrief.includes("！"), false);
  assert.ok(brief.keyTakeaways.length >= 2);
  assert.ok(brief.actionChecklist.length >= 2);
  assert.ok(brief.linkedinPostEn.includes("#LabourMarket"));
  assert.ok(brief.linkedinPostRu?.includes("#РынокТруда"));
});

test("editorial-briefing: infers confirmed confidence for official statistics sources", () => {
  assert.equal(inferConfidence("BLS", true), "confirmed");
  assert.equal(inferConfidence("Eurostat", false), "confirmed");
  assert.equal(inferConfidence("TechCrunch", false), "unconfirmed");
  assert.equal(inferImpactLevel(80), "high");
  assert.equal(inferImpactLevel(50), "medium");
  assert.equal(inferImpactLevel(20), "low");
});

test("editorial-briefing: infers affected groups and validates grounded numbers", () => {
  const groups = inferAffectedGroups("industry", ["Layoffs", "Labour Policy"], "New employment law affects union workers and CEO restructuring plans");
  assert.ok(groups.includes("Job Seekers"));
  assert.ok(groups.includes("Policymakers"));

  assert.equal(hasOnlyGroundedNumbers("Hiring rose 4.2% to 1200 roles.", "Report shows hiring rose 4.2% to 1,200 roles."), true);
  assert.equal(hasOnlyGroundedNumbers("Hiring rose 99.9%.", "Report shows hiring rose 4.2%."), false);
});
