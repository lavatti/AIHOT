import { z } from "zod";
import { sanitizeEnPunctuation } from "@aihot/backend/lib/text";

export const BRIEF_PROMPT_VERSION = "v4";

export const AffectedGroupSchema = z.enum([
  "Job Seekers",
  "HR & Recruiters",
  "Hiring Managers",
  "Executives",
  "Policymakers",
]);

export const EditorialBriefSchema = z.object({
  confidence: z.enum(["confirmed", "reported", "unconfirmed"]),
  impactLevel: z.enum(["low", "medium", "high"]),
  affectedGroups: z.array(AffectedGroupSchema).min(1).max(5),
  executiveBrief: z.string().min(20).max(600),
  keyTakeaways: z.array(z.string().min(8).max(320)).min(2).max(5),
  deepDiveSections: z.array(z.object({
    heading: z.string().min(4).max(160),
    body: z.string().min(20).max(2000),
  })).max(4),
  impactAnalysis: z.string().min(20).max(900),
  actionChecklist: z.array(z.string().min(8).max(280)).min(2).max(5),
  linkedinPostEn: z.string().min(20).max(1400),
  linkedinPostRu: z.string().min(20).max(1400).optional(),
});

export type EditorialBrief = z.infer<typeof EditorialBriefSchema>;

export interface BriefSourceInput {
  articleId: string;
  title: string;
  summary: string | null;
  reason: string | null;
  bodyText: string | null;
  sourceName: string;
  score: number | null;
  category: string | null;
  tags: readonly string[];
  selected: boolean;
}

export function inferImpactLevel(score: number | null): EditorialBrief["impactLevel"] {
  if (score !== null && score >= 70) return "high";
  if (score !== null && score >= 45) return "medium";
  return "low";
}

export function inferConfidence(sourceName: string, selected: boolean): EditorialBrief["confidence"] {
  const s = sourceName.toLowerCase();
  if (/\b(bls|eurostat|oecd|ilo|ons|nber|federal reserve|census|statcan|capmas|gov\.uk|europa\.eu)\b/.test(s)) {
    return "confirmed";
  }
  return selected ? "reported" : "unconfirmed";
}

export function inferAffectedGroups(
  category: string | null,
  tags: readonly string[],
  text: string,
): EditorialBrief["affectedGroups"] {
  const hay = `${category ?? ""} ${tags.join(" ")} ${text}`.toLowerCase();
  const groups = new Set<EditorialBrief["affectedGroups"][number]>();
  if (/layoff|hiring|job|career|remote|rto|salary|wage|resume|interview|candidate|unemploy/.test(hay)) {
    groups.add("Job Seekers");
  }
  if (/hr|recruit|talent|workforce|attrition|turnover|onboarding|pay transparency|ai in hr/.test(hay)) {
    groups.add("HR & Recruiters");
  }
  if (/manager|team|headcount|productivity|hybrid|return-to-office|rto|skills|reskill/.test(hay)) {
    groups.add("Hiring Managers");
  }
  if (/restructur|ceo|board|strategy|margin|forecast|macro|enterprise|earnings/.test(hay)) {
    groups.add("Executives");
  }
  if (/policy|law|directive|regulation|union|strike|court|act|government|ministry|tax|visa/.test(hay)) {
    groups.add("Policymakers");
  }
  if (groups.size === 0) {
    groups.add("HR & Recruiters");
    groups.add("Job Seekers");
  }
  return [...groups].slice(0, 4);
}

function splitSentences(text: string): string[] {
  return sanitizeEnPunctuation(text)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);
}

function buildActionChecklist(groups: EditorialBrief["affectedGroups"], category: string | null): string[] {
  const out: string[] = [];
  if (groups.includes("Job Seekers")) {
    out.push("Benchmark your target roles, compensation range, and location policy against the primary source linked below.");
  }
  if (groups.includes("HR & Recruiters")) {
    out.push("Review active requisitions, sourcing channels, and candidate messaging for alignment with this market shift.");
  }
  if (groups.includes("Hiring Managers")) {
    out.push("Pressure-test headcount plans and skill requirements for the next two quarters using the cited data points.");
  }
  if (groups.includes("Policymakers") || category === "industry") {
    out.push("Flag compliance timelines and reporting requirements for legal and people-operations review.");
  }
  if (groups.includes("Executives")) {
    out.push("Brief leadership on potential retention, labour-cost, or productivity implications before quarterly planning.");
  }
  if (out.length < 2) {
    out.push("Verify the headline figures directly in the primary source article before sharing internally.");
  }
  return out.slice(0, 4);
}

/**
 * Deterministic, zero-hallucination structured editorial briefing built directly
 * from the verified summary, editorial reason, and source body paragraphs.
 */
export function buildDeterministicBrief(input: BriefSourceInput): EditorialBrief {
  const title = sanitizeEnPunctuation(input.title.trim());
  const summary = sanitizeEnPunctuation((input.summary ?? "").trim());
  const reason = sanitizeEnPunctuation((input.reason ?? "").trim());
  const body = sanitizeEnPunctuation((input.bodyText ?? "").trim());

  const impactLevel = inferImpactLevel(input.score);
  const confidence = inferConfidence(input.sourceName, input.selected);
  const affectedGroups = inferAffectedGroups(input.category, input.tags, `${title} ${summary} ${reason}`);

  const executiveBrief = (summary || reason || title).slice(0, 580);

  const candidateSentences = [
    ...splitSentences(summary),
    ...splitSentences(reason),
    ...splitSentences(body.slice(0, 2400)),
  ];
  const seen = new Set<string>();
  const keyTakeaways: string[] = [];
  for (const s of candidateSentences) {
    const key = s.toLowerCase().slice(0, 60);
    if (seen.has(key)) continue;
    seen.add(key);
    keyTakeaways.push(s.slice(0, 300));
    if (keyTakeaways.length >= 4) break;
  }
  if (keyTakeaways.length < 2) {
    keyTakeaways.push(`Reported by ${input.sourceName}: ${title.slice(0, 200)}.`);
    keyTakeaways.push("Open the primary source below for full methodology, scope, and supporting data.");
  }

  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 120 && p.length <= 1600);

  const deepDiveSections = paragraphs.slice(0, 3).map((p, idx) => ({
    heading: idx === 0
      ? "Context & Core Findings"
      : idx === 1
        ? "Market & Workforce Implications"
        : "Additional Evidence from the Source",
    body: p.slice(0, 1500),
  }));

  const impactAnalysis = reason.length >= 25
    ? reason.slice(0, 880)
    : `This ${impactLevel}-impact signal from ${input.sourceName} affects ${affectedGroups.join(", ")}. Track follow-up reporting and compare against LabourLens indices for broader trend confirmation.`;

  const actionChecklist = buildActionChecklist(affectedGroups, input.category);

  const bullets = keyTakeaways.slice(0, 3).map((t) => `• ${t.slice(0, 180)}`);
  const linkedinPostEn = [
    title,
    "",
    ...bullets,
    "",
    `Source: ${input.sourceName}`,
    "Full structured briefing on LabourLens:",
    "#LabourMarket #Hiring #WorkforceIntelligence #HR",
  ].join("\n").slice(0, 1380);

  const linkedinPostRu = [
    title,
    "",
    `Источник: ${input.sourceName}`,
    `Значимость: ${impactLevel === "high" ? "высокое влияние" : impactLevel === "medium" ? "среднее влияние" : "сигнал"}`,
    "Полный брифинг и первоисточник на LabourLens:",
    "#РынокТруда #HR #Найм #Карьера",
  ].join("\n").slice(0, 1380);

  return {
    confidence,
    impactLevel,
    affectedGroups,
    executiveBrief: executiveBrief.length >= 20 ? executiveBrief : `${title} — signal reported by ${input.sourceName}.`,
    keyTakeaways,
    deepDiveSections,
    impactAnalysis,
    actionChecklist,
    linkedinPostEn,
    linkedinPostRu,
  };
}

/**
 * Verifies every 3+ digit or percentage number in generated takeaways/sections
 * appears inside the source material so fabricated statistics are rejected.
 */
export function findUngroundedNumbers(generated: string, sourceText: string): string[] {
  const normalize = (s: string) =>
    s
      .replace(/(\d),(\d)/g, "$1$2")
      .replace(/\b(\d+(?:\.\d+)?)\s*percent\b/gi, "$1%");
  const normGen = normalize(generated);
  const normSrc = normalize(sourceText);
  const nums = normGen.match(/\b\d+(?:\.\d+)?%|\b\d{3,}\b/g) ?? [];
  return [...new Set(nums.filter((n) => !normSrc.includes(n)))];
}

export function hasOnlyGroundedNumbers(generated: string, sourceText: string): boolean {
  return findUngroundedNumbers(generated, sourceText).length === 0;
}

export const LlmBriefPayloadSchema = z.object({
  executiveBrief: z.string().min(1),
  keyTakeaways: z.array(z.string().min(1)).min(2).max(8),
  deepDiveSections: z.array(z.object({
    heading: z.string().min(1),
    body: z.string().min(1),
  })).max(6).optional().default([]),
  impactAnalysis: z.string().min(1),
  actionChecklist: z.array(z.string().min(1)).min(2).max(8),
  linkedinPostEn: z.string().min(1),
  linkedinPostRu: z.string().nullable().optional(),
});

export type LlmBriefPayload = z.infer<typeof LlmBriefPayloadSchema>;

/**
 * Sanitizes CJK punctuation and validates that an LLM-enriched editorial brief
 * contains zero ungrounded statistics before accepting it over the deterministic baseline.
 */
export function mergeGroundedLlmBrief(
  baseline: EditorialBrief,
  candidate: LlmBriefPayload,
  sourceText: string,
): { brief: EditorialBrief; status: "ready" | "fallback"; mode: "llm_grounded" | "llm_fallback"; reason?: string } {
  const exec = sanitizeEnPunctuation(candidate.executiveBrief.trim()).slice(0, 600);
  const takeaways = candidate.keyTakeaways
    .map((s) => sanitizeEnPunctuation(s.trim()).slice(0, 320))
    .filter((s) => s.length >= 8)
    .slice(0, 5);
  const sections = (candidate.deepDiveSections ?? [])
    .map((sec) => ({
      heading: sanitizeEnPunctuation(sec.heading.trim()).slice(0, 160),
      body: sanitizeEnPunctuation(sec.body.trim()).slice(0, 2000),
    }))
    .filter((sec) => sec.heading.length >= 4 && sec.body.length >= 20)
    .slice(0, 4);
  const impact = sanitizeEnPunctuation(candidate.impactAnalysis.trim()).slice(0, 900);
  const checklist = candidate.actionChecklist
    .map((s) => sanitizeEnPunctuation(s.trim()).slice(0, 280))
    .filter((s) => s.length >= 8)
    .slice(0, 5);
  const postEn = sanitizeEnPunctuation(candidate.linkedinPostEn.trim()).slice(0, 1400);
  const rawRu = typeof candidate.linkedinPostRu === "string"
    ? sanitizeEnPunctuation(candidate.linkedinPostRu.trim()).slice(0, 1400)
    : "";

  const cleaned: EditorialBrief = {
    ...baseline,
    executiveBrief: exec.length >= 20 ? exec : baseline.executiveBrief,
    keyTakeaways: takeaways.length >= 2 ? takeaways : baseline.keyTakeaways,
    deepDiveSections: sections,
    impactAnalysis: impact.length >= 20 ? impact : baseline.impactAnalysis,
    actionChecklist: checklist.length >= 2 ? checklist : baseline.actionChecklist,
    linkedinPostEn: postEn.length >= 20 ? postEn : baseline.linkedinPostEn,
    linkedinPostRu: rawRu.length >= 20 ? rawRu : baseline.linkedinPostRu,
  };

  const parsed = EditorialBriefSchema.safeParse(cleaned);
  if (!parsed.success) {
    return {
      brief: baseline,
      status: "fallback",
      mode: "llm_fallback",
      reason: `schema:${parsed.error.issues.map((i) => i.path.join(".")).join(",")}`,
    };
  }

  const combinedGenerated = [
    parsed.data.executiveBrief,
    ...parsed.data.keyTakeaways,
    ...parsed.data.deepDiveSections.map((s) => `${s.heading} ${s.body}`),
    parsed.data.impactAnalysis,
    ...parsed.data.actionChecklist,
  ].join("\n");

  const ungrounded = findUngroundedNumbers(combinedGenerated, sourceText);
  if (ungrounded.length > 0) {
    return {
      brief: baseline,
      status: "fallback",
      mode: "llm_fallback",
      reason: `ungrounded_numbers:${ungrounded.slice(0, 6).join(",")}`,
    };
  }

  return { brief: parsed.data, status: "ready", mode: "llm_grounded" };
}
