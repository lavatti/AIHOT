import { sql } from "@aihot/backend/db";
import {
  BRIEF_PROMPT_VERSION,
  buildDeterministicBrief,
  EditorialBriefSchema,
  type BriefSourceInput,
  type EditorialBrief,
} from "./schema.ts";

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
    const brief = buildDeterministicBrief(input);
    await upsertEditorialBrief(r.article_id, brief, { model: "deterministic", status: "ready" });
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

  const brief = buildDeterministicBrief({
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
  return upsertEditorialBrief(r.article_id, brief, { model: "deterministic", status: "ready" });
}
