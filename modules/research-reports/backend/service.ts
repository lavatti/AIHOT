import { z } from "zod";
import { modelCallsEnabled } from "@aihot/backend/config";
import { chatJson } from "@aihot/backend/providers/llm";
import { sql } from "@aihot/backend/db";
import {
  buildCitationsFromEvidence,
  buildDeterministicReport,
  computeInputsHash,
  validateGroundedCitations,
  type EvidenceCountryItem,
  type EvidenceIndexItem,
  type EvidencePack,
  type EvidencePublicationItem,
  type ReportCitation,
  type ResearchReportBody,
  type SynthesizedReportPayload,
} from "./synthesize.ts";

export interface ResearchReportRow {
  id: number;
  slug: string;
  period_start: string;
  period_end: string;
  report_kind: string;
  status: string;
  title_en: string;
  title_zh: string;
  summary_en: string;
  summary_zh: string;
  body_en: ResearchReportBody;
  body_zh: ResearchReportBody;
  linkedin_post_en: string;
  linkedin_post_zh: string;
  inputs_hash: string;
  generation_mode: string;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
  updated_at: string;
  citation_count?: number;
}

export interface ResearchReportDetail {
  report: ResearchReportRow;
  citations: ReportCitation[];
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the default 7-day evidence window ending today (UTC).
 */
export function defaultReportWindow(now = new Date()): { periodStart: string; periodEnd: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end.getTime() - 6 * 86_400_000);
  return { periodStart: isoDate(start), periodEnd: isoDate(end) };
}

/**
 * Collects grounded indices, country signals, and non-suppressed publications for a date window.
 */
export async function collectEvidenceWindow(periodStart: string, periodEnd: string): Promise<EvidencePack> {
  const indices = await sql<EvidenceIndexItem[]>`
    SELECT d.slug, d.name,
      COALESCE(p.value, 0)::float8 AS value,
      COALESCE(p.delta_7d, 0)::float8 AS delta_7d,
      COALESCE(p.sample_size, 0)::int AS sample_size
    FROM labor_index_definitions d
    LEFT JOIN LATERAL (
      SELECT value, delta_7d, sample_size
      FROM labor_index_points
      WHERE index_slug = d.slug
      ORDER BY period_date DESC
      LIMIT 1
    ) p ON true
    ORDER BY d.slug ASC
  `.catch(() => [] as EvidenceIndexItem[]);

  const countries = await sql<EvidenceCountryItem[]>`
    SELECT c.code, c.name_en, c.name_zh,
      COUNT(DISTINCT t.article_id)::int AS article_count,
      COALESCE(AVG(pub.score), 0)::float8 AS avg_score
    FROM country_article_tags t
    JOIN countries c ON c.code = t.country_code
    JOIN publications pub ON pub.article_id = t.article_id
    WHERE NOT pub.suppress_original
      AND pub.visibility = 'public'
      AND pub.timeline_at::date BETWEEN ${periodStart}::date AND ${periodEnd}::date
    GROUP BY c.code, c.name_en, c.name_zh
    ORDER BY article_count DESC, avg_score DESC
    LIMIT 10
  `.catch(() => [] as EvidenceCountryItem[]);

  const publications = await sql<EvidencePublicationItem[]>`
    SELECT p.article_id AS id,
      COALESCE(NULLIF(p.original_title, ''), p.title) AS title_en,
      p.title AS title_zh,
      COALESCE(p.summary, '') AS summary_en,
      COALESCE(p.summary, '') AS summary_zh,
      COALESCE(s.name, 'Source') AS source_name,
      p.url,
      COALESCE(p.score, 0)::float8 AS score,
      p.timeline_at::text AS timeline_at
    FROM publications p
    LEFT JOIN sources s ON s.id = p.source_id
    WHERE NOT p.suppress_original
      AND p.visibility = 'public'
      AND (p.selected OR p.eligible)
      AND p.timeline_at::date BETWEEN ${periodStart}::date AND ${periodEnd}::date
    ORDER BY p.selected DESC, p.score DESC, p.timeline_at DESC
    LIMIT 25
  `;

  const citations = buildCitationsFromEvidence(indices, countries, publications);
  const inputsHash = computeInputsHash(periodStart, periodEnd, indices, countries, publications);
  return { periodStart, periodEnd, indices, countries, publications, citations, inputsHash };
}

const LlmNarrativeSchema = z.object({
  title_en: z.string().min(1),
  summary_en: z.string().min(1),
  key_takeaways_en: z.array(z.object({
    text: z.string().min(1),
    citation_keys: z.array(z.string()).min(1),
  })).min(2).max(8),
  linkedin_post_en: z.string().min(1),
});

async function synthesizeWithOptionalLlm(pack: EvidencePack): Promise<SynthesizedReportPayload> {
  const baseline = buildDeterministicReport(pack);
  if (!modelCallsEnabled() || pack.citations.length === 0) return baseline;

  const validKeys = new Set(pack.citations.map((c) => c.citation_key));
  const evidenceLines = pack.citations.map((c) => `[${c.citation_key}] (${c.source_type}) ${c.title} — ${c.source_name}`).join("\n");

  try {
    const out = await chatJson({
      model: "default",
      purpose: "research_report.synthesize",
      subject: `period:${pack.periodStart}_${pack.periodEnd}`,
      promptVersion: "v2",
      maxTokens: 3200,
      schema: LlmNarrativeSchema,
      system: [
        "You are a labour-market research analyst. Summarize ONLY the provided evidence citations [C#]. Never invent numbers or citations.",
        "Every key takeaway must include valid [C#] tokens in text and matching entries in citation_keys.",
        'Return a single JSON object with EXACT keys: {"title_en":"...","summary_en":"...","key_takeaways_en":[{"text":"... [C1]","citation_keys":["C1"]}],"linkedin_post_en":"..."}.',
      ].join(" "),
      user: `Period: ${pack.periodStart} to ${pack.periodEnd}\n\nEvidence:\n${evidenceLines}`,
    });

    const titleEn = out.data.title_en.trim().slice(0, 160);
    const summaryEn = out.data.summary_en.trim().slice(0, 400);
    const takeawaysEn = out.data.key_takeaways_en.slice(0, 5).map((k) => ({
      text: k.text.trim().slice(0, 400),
      citation_keys: k.citation_keys,
    }));
    const linkedinEn = out.data.linkedin_post_en.trim().slice(0, 1300);

    const candidateBodyEn: ResearchReportBody = {
      ...baseline.body_en,
      key_takeaways: takeawaysEn,
    };
    const check = validateGroundedCitations(candidateBodyEn, validKeys);
    if (!check.valid) {
      console.warn("[research-reports] citation fallback", { period: pack.periodStart, unknownKeys: check.unknownKeys, uncitedTakeaways: check.uncitedTakeaways });
      return { ...baseline, generation_mode: "llm_fallback" };
    }
    return {
      ...baseline,
      title_en: titleEn.length >= 8 ? titleEn : baseline.title_en,
      summary_en: summaryEn.length >= 16 ? summaryEn : baseline.summary_en,
      body_en: candidateBodyEn,
      linkedin_post_en: linkedinEn.length >= 40 ? linkedinEn : baseline.linkedin_post_en,
      generation_mode: "llm_grounded",
    };
  } catch (err) {
    console.warn("[research-reports] llm error", {
      period: pack.periodStart,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ...baseline, generation_mode: "llm_fallback" };
  }
}

/**
 * Generates and persists a draft research report for the requested (or latest 7-day) window.
 */
export async function generateResearchReportDraft(opts?: {
  periodStart?: string;
  periodEnd?: string;
  reportKind?: "weekly" | "thematic";
}): Promise<ResearchReportDetail> {
  const win = opts?.periodStart && opts?.periodEnd
    ? { periodStart: opts.periodStart, periodEnd: opts.periodEnd }
    : defaultReportWindow();
  const reportKind = opts?.reportKind ?? "weekly";
  const pack = await collectEvidenceWindow(win.periodStart, win.periodEnd);

  const existingSame = await sql<ResearchReportRow[]>`
    SELECT * FROM research_reports
    WHERE period_start = ${win.periodStart}::date
      AND period_end = ${win.periodEnd}::date
      AND inputs_hash = ${pack.inputsHash}
      AND status = 'draft'
    ORDER BY id DESC
    LIMIT 1
  `;
  if (existingSame[0]) {
    const citations = await sql<ReportCitation[]>`
      SELECT citation_key, source_type, source_ref, title, source_name, url, published_at::text, excerpt
      FROM research_report_citations
      WHERE report_id = ${existingSame[0].id}
      ORDER BY id ASC
    `;
    return { report: existingSame[0], citations };
  }

  const synthesized = await synthesizeWithOptionalLlm(pack);
  const slugBase = `${win.periodEnd}-${reportKind}-pulse`;
  const slug = `${slugBase}-${pack.inputsHash.slice(0, 6)}`;

  const report = await sql.begin(async (tx) => {
    const rows = await tx<ResearchReportRow[]>`
      INSERT INTO research_reports (
        slug, period_start, period_end, report_kind, status,
        title_en, title_zh, summary_en, summary_zh,
        body_en, body_zh, linkedin_post_en, linkedin_post_zh,
        inputs_hash, generation_mode
      ) VALUES (
        ${slug}, ${win.periodStart}::date, ${win.periodEnd}::date, ${reportKind}, 'draft',
        ${synthesized.title_en}, ${synthesized.title_zh}, ${synthesized.summary_en}, ${synthesized.summary_zh},
        ${tx.json(synthesized.body_en as never)}, ${tx.json(synthesized.body_zh as never)},
        ${synthesized.linkedin_post_en}, ${synthesized.linkedin_post_zh},
        ${pack.inputsHash}, ${synthesized.generation_mode}
      )
      ON CONFLICT (slug) DO UPDATE SET
        body_en = EXCLUDED.body_en,
        body_zh = EXCLUDED.body_zh,
        linkedin_post_en = EXCLUDED.linkedin_post_en,
        linkedin_post_zh = EXCLUDED.linkedin_post_zh,
        generation_mode = EXCLUDED.generation_mode,
        updated_at = now()
      RETURNING id, slug, period_start::text, period_end::text, report_kind, status,
        title_en, title_zh, summary_en, summary_zh, body_en, body_zh,
        linkedin_post_en, linkedin_post_zh, inputs_hash, generation_mode,
        published_at::text, published_by, created_at::text, updated_at::text
    `;
    const created = rows[0]!;
    await tx`DELETE FROM research_report_citations WHERE report_id = ${created.id}`;
    for (const c of pack.citations) {
      await tx`
        INSERT INTO research_report_citations (
          report_id, citation_key, source_type, source_ref, title, source_name, url, published_at, excerpt
        ) VALUES (
          ${created.id}, ${c.citation_key}, ${c.source_type}, ${c.source_ref},
          ${c.title}, ${c.source_name}, ${c.url}, ${c.published_at}, ${c.excerpt}
        )
      `;
    }
    return created;
  });

  return { report, citations: pack.citations };
}

/**
 * Lists published research reports for public consumption.
 */
export async function listPublishedResearchReports(limit = 20, offset = 0): Promise<ResearchReportRow[]> {
  return sql<ResearchReportRow[]>`
    SELECT r.id, r.slug, r.period_start::text, r.period_end::text, r.report_kind, r.status,
      r.title_en, r.title_zh, r.summary_en, r.summary_zh, r.body_en, r.body_zh,
      r.linkedin_post_en, r.linkedin_post_zh, r.inputs_hash, r.generation_mode,
      r.published_at::text, r.published_by, r.created_at::text, r.updated_at::text,
      (SELECT COUNT(*)::int FROM research_report_citations c WHERE c.report_id = r.id) AS citation_count
    FROM research_reports r
    WHERE r.status = 'published'
    ORDER BY r.published_at DESC NULLS LAST, r.id DESC
    LIMIT ${Math.max(1, Math.min(100, limit))}
    OFFSET ${Math.max(0, offset)}
  `;
}

/**
 * Loads a single published research report and its citations by slug.
 */
export async function getPublishedResearchReport(slug: string): Promise<ResearchReportDetail | null> {
  const rows = await sql<ResearchReportRow[]>`
    SELECT id, slug, period_start::text, period_end::text, report_kind, status,
      title_en, title_zh, summary_en, summary_zh, body_en, body_zh,
      linkedin_post_en, linkedin_post_zh, inputs_hash, generation_mode,
      published_at::text, published_by, created_at::text, updated_at::text
    FROM research_reports
    WHERE slug = ${slug} AND status = 'published'
    LIMIT 1
  `;
  const report = rows[0];
  if (!report) return null;
  const citations = await sql<ReportCitation[]>`
    SELECT citation_key, source_type, source_ref, title, source_name, url, published_at::text, excerpt
    FROM research_report_citations
    WHERE report_id = ${report.id}
    ORDER BY id ASC
  `;
  return { report, citations };
}
