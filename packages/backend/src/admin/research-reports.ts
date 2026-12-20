import type { AdminResearchReportRow, AdminResearchReportsOverview } from "@aihot/contracts/admin";
import { sql, type Db } from "../db.ts";

/**
 * Lists all research reports (draft, published, archived) for Admin UI & MCP.
 */
export async function listAdminResearchReports(): Promise<AdminResearchReportsOverview> {
  const reports = await sql<AdminResearchReportRow[]>`
    SELECT r.id, r.slug, r.period_start::text, r.period_end::text, r.report_kind, r.status,
      r.title_en, r.title_zh, r.summary_en, r.summary_zh, r.inputs_hash, r.generation_mode,
      (SELECT COUNT(*)::int FROM research_report_citations c WHERE c.report_id = r.id) AS citation_count,
      r.published_at::text, r.published_by, r.created_at::text, r.updated_at::text
    FROM research_reports r
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT 100
  `.catch(() => [] as AdminResearchReportRow[]);
  return { reports };
}

/**
 * Loads a single research report row for L2 approval diff generation.
 */
export async function getAdminResearchReport(id: number, db: Db = sql): Promise<AdminResearchReportRow | null> {
  const rows = await db<AdminResearchReportRow[]>`
    SELECT r.id, r.slug, r.period_start::text, r.period_end::text, r.report_kind, r.status,
      r.title_en, r.title_zh, r.summary_en, r.summary_zh, r.inputs_hash, r.generation_mode,
      (SELECT COUNT(*)::int FROM research_report_citations c WHERE c.report_id = r.id) AS citation_count,
      r.published_at::text, r.published_by, r.created_at::text, r.updated_at::text
    FROM research_reports r
    WHERE r.id = ${id}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

/**
 * Transitions a research report to `published` inside the caller's transaction.
 */
export async function applyPublishResearchReport(
  db: Db,
  id: number,
  actor: string,
): Promise<AdminResearchReportRow | null> {
  const rows = await db<AdminResearchReportRow[]>`
    UPDATE research_reports
    SET status = 'published',
      published_at = COALESCE(published_at, now()),
      published_by = ${actor},
      updated_at = now()
    WHERE id = ${id}
    RETURNING id, slug, period_start::text, period_end::text, report_kind, status,
      title_en, title_zh, summary_en, summary_zh, inputs_hash, generation_mode,
      (SELECT COUNT(*)::int FROM research_report_citations c WHERE c.report_id = research_reports.id) AS citation_count,
      published_at::text, published_by, created_at::text, updated_at::text
  `;
  return rows[0] ?? null;
}

/**
 * Transitions a research report to `archived` inside the caller's transaction.
 */
export async function applyArchiveResearchReport(db: Db, id: number): Promise<AdminResearchReportRow | null> {
  const rows = await db<AdminResearchReportRow[]>`
    UPDATE research_reports
    SET status = 'archived',
      updated_at = now()
    WHERE id = ${id}
    RETURNING id, slug, period_start::text, period_end::text, report_kind, status,
      title_en, title_zh, summary_en, summary_zh, inputs_hash, generation_mode,
      (SELECT COUNT(*)::int FROM research_report_citations c WHERE c.report_id = research_reports.id) AS citation_count,
      published_at::text, published_by, created_at::text, updated_at::text
  `;
  return rows[0] ?? null;
}
