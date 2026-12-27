import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDeterministicBrief,
  EditorialBriefSchema,
  hasOnlyGroundedNumbers,
  inferAffectedGroups,
  inferConfidence,
  inferImpactLevel,
  mergeGroundedLlmBrief,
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
  assert.equal(hasOnlyGroundedNumbers("Hiring rose 1,400 roles (20%).", "Report shows 1,400 roles and 20 percent growth."), true);
  assert.equal(hasOnlyGroundedNumbers("Hiring rose 99.9%.", "Report shows hiring rose 4.2%."), false);
});

test("editorial-briefing: mergeGroundedLlmBrief accepts grounded LLM output and rejects fabricated numbers", () => {
  const sourceText = "Amazon plans to cut 1400 roles across EMEA recruiting teams, reducing hiring capacity by 12.5% according to the internal memo.";
  const baseline = buildDeterministicBrief({
    articleId: "art-2",
    title: "Amazon cuts 1,400 EMEA roles",
    summary: sourceText,
    reason: "Signals tighter recruiting budgets in Q1.",
    bodyText: sourceText,
    sourceName: "Reuters",
    score: 72,
    category: "industry",
    tags: ["Layoffs"],
    selected: true,
  });

  const grounded = mergeGroundedLlmBrief(baseline, {
    executiveBrief: "Amazon plans to cut 1400 roles across EMEA recruiting teams, lowering hiring capacity by 12.5%.",
    keyTakeaways: [
      "1400 roles are targeted across EMEA recruiting teams。",
      "Hiring capacity drops by 12.5% based on the internal memo.",
    ],
    deepDiveSections: [{
      heading: "Regional Impact",
      body: "The reduction focuses on EMEA recruiting operations and slows hiring capacity by 12.5% across affected markets.",
    }],
    impactAnalysis: "Tighter recruiting capacity indicates slower enterprise hiring demand across EMEA.",
    actionChecklist: [
      "Review open EMEA sourcing pipelines for exposure to slower enterprise hiring.",
      "Benchmark candidate response timelines across regional teams.",
    ],
    linkedinPostEn: "Amazon plans to cut 1400 EMEA recruiting roles (-12.5% capacity). Key takeaways on LabourLens:",
  }, sourceText);
  assert.equal(grounded.mode, "llm_grounded");
  assert.equal(grounded.status, "ready");
  assert.equal(grounded.brief.keyTakeaways[0]!.includes("。"), false);

  const hallucinated = mergeGroundedLlmBrief(baseline, {
    executiveBrief: "Amazon plans to cut 9500 roles globally, lowering hiring capacity by 48.0% next quarter.",
    keyTakeaways: [
      "9500 roles are allegedly impacted across all divisions.",
      "Hiring capacity drops by 48.0% according to no cited source.",
    ],
    deepDiveSections: [{
      heading: "Unverified Claim",
      body: "This section intentionally injects fabricated numbers (9500 and 48.0%) that must be rejected.",
    }],
    impactAnalysis: "Fabricated statistic test — must trigger deterministic fallback.",
    actionChecklist: [
      "Reject ungrounded numbers automatically before saving.",
      "Fall back cleanly to the verified deterministic briefing.",
    ],
    linkedinPostEn: "Unverified claim with 9500 roles must never be persisted.",
  }, sourceText);
  assert.equal(hallucinated.mode, "llm_fallback");
  assert.equal(hallucinated.status, "fallback");
  assert.equal(hallucinated.brief.executiveBrief, baseline.executiveBrief);
});
