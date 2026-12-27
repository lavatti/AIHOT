import { modelCallsEnabled } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import {
  BRIEF_PROMPT_VERSION,
  buildDeterministicBrief,
  EditorialBriefSchema,
  LlmBriefPayloadSchema,
  mergeGroundedLlmBrief,
  type BriefSourceInput,
  type EditorialBrief,
} from "./schema.ts";

const EDITORIAL_BRIEF_SYSTEM_PROMPT = [
  "You are a senior labour-market editor writing an original structured briefing for LinkedIn professionals (in the style of seo.beer).",
  "Use ONLY facts, figures, percentages, and quotes present in the provided source text.",
  "NEVER invent statistics, timelines, percentages, or citations.",
  "Write crisp English prose with ASCII punctuation only (no CJK punctuation).",
  "Return a single JSON object with EXACT keys:",
  '{"executiveBrief":"2-3 sentences","keyTakeaways":["fact 1","fact 2","fact 3"],"deepDiveSections":[{"heading":"...","body":"..."}],"impactAnalysis":"...","actionChecklist":["step 1","step 2"],"linkedinPostEn":"...","linkedinPostRu":"..."}.',
  "Use an empty array [] for deepDiveSections if the source material is short. Never return null for required string fields.",
].join(" ");

async function synthesizeEditorialBrief(
  input: BriefSourceInput,
): Promise<{ brief: EditorialBrief; model: string; status: "ready" | "fallback" }> {
  const baseline = buildDeterministicBrief(input);
  const sourceText = [input.title, input.summary ?? "", input.reason ?? "", (input.bodyText ?? "").slice(0, 6000)].join("\n\n");

  if (!modelCallsEnabled() || sourceText.trim().length < 80) {
    return { brief: baseline, model: "deterministic", status: "ready" };
  }

  try {
    const out = await chatJson({
      model: "default",
      purpose: "editorial_brief.synthesize",
      subject: `article:${input.articleId}`,
      promptVersion: BRIEF_PROMPT_VERSION,
      maxTokens: 3200,
      schema: LlmBriefPayloadSchema,
      system: EDITORIAL_BRIEF_SYSTEM_PROMPT,
      user: [
        `Source: ${input.sourceName}`,
        `Score: ${input.score ?? "n/a"} | Selected: ${input.selected}`,
        `Category: ${input.category ?? "general"} | Tags: ${input.tags.join(", ") || "none"}`,
        "",
        `Material:\n${sourceText}`,
      ].join("\n"),
    });
    const merged = mergeGroundedLlmBrief(baseline, out.data, sourceText);
    if (merged.status === "fallback" && merged.reason) {
      console.warn("[editorial-briefing] fallback", { articleId: input.articleId, reason: merged.reason });
    }
    return { brief: merged.brief, model: merged.mode, status: merged.status };
  } catch (err) {
    console.warn("[editorial-briefing] llm error", {
      articleId: input.articleId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { brief: baseline, model: "llm_fallback", status: "fallback" };
  }
}

export interface EditorialBriefRecord {
  article_id: string;
  input_revision: number;
  prompt_version: string;
  model: string | null;
  status: "ready" | "fallback" | "failed";
  brief: EditorialBrief;
  updated_at: string;
}

export async function getEditorialBrief(articleId: string): Promise<EditorialBriefRecord | null> {
  const [row] = await sql<EditorialBriefRecord[]>`
    SELECT article_id, input_revision, prompt_version, model, status, brief, updated_at::text AS updated_at
    FROM editorial_briefs
    WHERE article_id = ${articleId}
    LIMIT 1
  `;
  if (!row) return null;
  const parsed = EditorialBriefSchema.safeParse(row.brief);
  if (!parsed.success) return null;
  return { ...row, brief: parsed.data };
}

export async function upsertEditorialBrief(
  articleId: string,
  brief: EditorialBrief,
  opts: { inputRevision?: number; model?: string | null; status?: "ready" | "fallback" | "failed" } = {},
): Promise<EditorialBriefRecord> {
  const valid = EditorialBriefSchema.parse(brief);
  const inputRevision = opts.inputRevision ?? 1;
  const model = opts.model ?? "deterministic";
  const status = opts.status ?? "ready";
  const [row] = await sql<EditorialBriefRecord[]>`
    INSERT INTO editorial_briefs (article_id, input_revision, prompt_version, model, status, brief, created_at, updated_at)
    VALUES (${articleId}, ${inputRevision}, ${BRIEF_PROMPT_VERSION}, ${model}, ${status}, ${sql.json(valid as never)}, now(), now())
    ON CONFLICT (article_id) DO UPDATE SET
      input_revision = EXCLUDED.input_revision,
      prompt_version = EXCLUDED.prompt_version,
      model = EXCLUDED.model,
      status = EXCLUDED.status,
      brief = EXCLUDED.brief,
      updated_at = now()
    RETURNING article_id, input_revision, prompt_version, model, status, brief, updated_at::text AS updated_at
  `;
  return { ...row!, brief: valid };
}

/**
 * Generates deterministic grounded briefings on demand or via hourly schedule.
 * Strictly bounded by `limit` and scoped to public selected/scored publications.
 */
export async function generateMissingBriefs(limit = 25): Promise<{ generated: number; checked: number }> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = await sql<Array<{
    article_id: string;
    title: string;
    summary: string | null;
    reason: string | null;
    body_text: string | null;
    source_name: string;
    score: number | null;
    category: string | null;
    tags: string[] | null;
    selected: boolean;
  }>>`
    SELECT
      p.article_id,
      p.title,
      p.summary,
      p.reason,
      a.body_text,
      COALESCE(s.name, 'Source') AS source_name,
      p.score::float8 AS score,
      p.category,
      p.tags,
      p.selected
    FROM publications p
    JOIN articles a ON a.id = p.article_id
    LEFT JOIN sources s ON s.id = p.source_id
    LEFT JOIN editorial_briefs eb ON eb.article_id = p.article_id AND eb.prompt_version = ${BRIEF_PROMPT_VERSION}
    WHERE p.visibility = 'public'
      AND (p.selected = true OR COALESCE(p.score, 0) >= 45)
      AND eb.article_id IS NULL
    ORDER BY p.selected DESC, p.timeline_at DESC
    LIMIT ${safeLimit}
  `;

  let generated = 0;
  for (const r of rows) {
    const input: BriefSourceInput = {
      articleId: r.article_id,
      title: r.title,
      summary: r.summary,
      reason: r.reason,
      bodyText: r.body_text,
      sourceName: r.source_name,
      score: r.score,
      category: r.category,
      tags: Array.isArray(r.tags) ? r.tags : [],
      selected: r.selected,
    };
    const synthesized = await synthesizeEditorialBrief(input);
    await upsertEditorialBrief(r.article_id, synthesized.brief, { model: synthesized.model, status: synthesized.status });
    generated += 1;
  }
  return { generated, checked: rows.length };
}

/**
 * Generates and stores a briefing immediately for a single public article if missing.
 */
export async function ensureEditorialBrief(articleId: string): Promise<EditorialBriefRecord | null> {
  const existing = await getEditorialBrief(articleId);
  if (existing) return existing;

  const [r] = await sql<Array<{
    article_id: string;
    title: string;
    summary: string | null;
    reason: string | null;
    body_text: string | null;
    source_name: string;
    score: number | null;
    category: string | null;
    tags: string[] | null;
    selected: boolean;
  }>>`
    SELECT
      p.article_id,
      p.title,
      p.summary,
      p.reason,
      a.body_text,
      COALESCE(s.name, 'Source') AS source_name,
      p.score::float8 AS score,
      p.category,
      p.tags,
      p.selected
    FROM publications p
    JOIN articles a ON a.id = p.article_id
    LEFT JOIN sources s ON s.id = p.source_id
    WHERE p.article_id = ${articleId}
      AND p.visibility = 'public'
    LIMIT 1
  `;
  if (!r) return null;

  const synthesized = await synthesizeEditorialBrief({
    articleId: r.article_id,
    title: r.title,
    summary: r.summary,
    reason: r.reason,
    bodyText: r.body_text,
    sourceName: r.source_name,
    score: r.score,
    category: r.category,
    tags: Array.isArray(r.tags) ? r.tags : [],
    selected: r.selected,
  });
  return upsertEditorialBrief(r.article_id, synthesized.brief, { model: synthesized.model, status: synthesized.status });
}
