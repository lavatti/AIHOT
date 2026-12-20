import { z } from "zod";
import { SITE } from "@aihot/site";
import type { ServerModule } from "@aihot/backend/modules";
import { sessionPrincipal } from "@aihot/backend/admin/auth";
import { audit } from "@aihot/backend/audit";
import { ogEtag, renderOg, type OgCard } from "@aihot/backend/media/og";
import {
  generateResearchReportDraft,
  getPublishedResearchReport,
  listPublishedResearchReports,
} from "./backend/service.ts";

const OG_CACHE_CONTROL = "public, max-age=300, s-maxage=3600, must-revalidate";

const GenerateBodySchema = z.object({
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reportKind: z.enum(["weekly", "thematic"]).optional(),
});

function parseOgSlug(file: string): string | null {
  if (!file.endsWith(".png")) return null;
  const slug = file.slice(0, -4);
  return /^[a-z0-9-]+$/i.test(slug) ? slug : null;
}

export const researchReportsServer: ServerModule = {
  name: "research-reports",

  http(app) {
    app.get<{ Querystring: { limit?: string; offset?: string } }>("/api/research-reports", async (req, reply) => {
      const limit = Number(req.query.limit ?? 20);
      const offset = Number(req.query.offset ?? 0);
      const reports = await listPublishedResearchReports(
        Number.isFinite(limit) ? limit : 20,
        Number.isFinite(offset) ? offset : 0,
      );
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return { reports };
    });

    app.get<{ Params: { slug: string } }>("/api/research-reports/:slug", async (req, reply) => {
      const detail = await getPublishedResearchReport(req.params.slug);
      if (!detail) return reply.code(404).send({ error: "Research report not found" });
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return detail;
    });

    const handleOg = async (slugFile: string, en: boolean, req: { headers: Record<string, string | string[] | undefined> }, reply: any) => {
      const slug = parseOgSlug(slugFile);
      if (!slug) return reply.code(404).send({ error: "Not found" });
      const detail = await getPublishedResearchReport(slug);
      if (!detail) return reply.code(404).send({ error: "Research report not found" });

      const { report, citations } = detail;
      const topKpi = (en ? report.body_en : report.body_zh).kpis[0];
      const card: OgCard = {
        kicker: en
          ? `Research Report · ${report.period_start} – ${report.period_end}`
          : `深度研报 · ${report.period_start} – ${report.period_end}`,
        title: en ? report.title_en : report.title_zh,
        subtitle: en ? report.summary_en : report.summary_zh,
        meta: en
          ? `${citations.length} verified citations · LabourLens`
          : `${citations.length} 条核验引文 · LabourLens`,
        badge: topKpi ? { value: topKpi.value, label: topKpi.label } : null,
        accent: "teal",
        ...(en ? { lang: "en" as const } : {}),
      };

      const etag = ogEtag(card);
      const ifNoneMatch = req.headers["if-none-match"];
      if (typeof ifNoneMatch === "string" && ifNoneMatch === etag) {
        return reply.code(304).header("ETag", etag).header("Cache-Control", OG_CACHE_CONTROL).send();
      }
      const { png } = await renderOg(card);
      return reply
        .header("Content-Type", "image/png")
        .header("ETag", etag)
        .header("Cache-Control", OG_CACHE_CONTROL)
        .send(png);
    };

    app.get<{ Params: { file: string } }>("/og/research/:file", (req, reply) => handleOg(req.params.file, SITE.locale === "en", req, reply));
    app.get<{ Params: { file: string } }>("/og/en/research/:file", (req, reply) => handleOg(req.params.file, true, req, reply));

    app.post<{ Body: { periodStart?: string; periodEnd?: string; reportKind?: "weekly" | "thematic" } }>(
      "/api/admin/research-reports/generate",
      async (req, reply) => {
        const session = await sessionPrincipal(req.headers.cookie);
        if (!session) return reply.code(401).send({ error: "Unauthorized" });
        const csrf = req.headers["x-csrf-token"];
        if (typeof csrf !== "string" || csrf !== session.csrf) {
          return reply.code(403).send({ error: "Invalid CSRF token" });
        }
        const parsed = GenerateBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          return reply.code(400).send({ error: "Invalid request body" });
        }
        const created = await generateResearchReportDraft(parsed.data);
        await audit(
          session.name,
          "research_report.generate",
          `research_report:${created.report.id}`,
          "Generated research report draft",
          null,
          { slug: created.report.slug, generation_mode: created.report.generation_mode },
          { requestId: req.id },
        );
        return reply.code(201).send(created);
      },
    );
  },

  schedules: [
    {
      name: "research-reports.weekly",
      cron: "0 8 * * 1",
      missed: "skip",
      run: () => generateResearchReportDraft({ reportKind: "weekly" }),
    },
  ],

  sitemap: {
    async entries() {
      const reports = await listPublishedResearchReports(50, 0);
      return [
        { loc: "/reports", changefreq: "weekly", priority: 0.8, english: true },
        ...reports.map((r) => ({
          loc: `/reports/${r.slug}`,
          lastmod: r.published_at ? new Date(r.published_at) : new Date(r.updated_at),
          changefreq: "monthly",
          priority: 0.7,
          english: true,
          revision: r.inputs_hash.slice(0, 12),
        })),
      ];
    },
  },

  llms() {
    return {
      api: ["- `GET /api/research-reports` and `GET /api/research-reports/:slug` — Grounded weekly labour-market research reports with citations"],
      pages: ["- `/reports` — Published research reports"],
    };
  },

  agent: {
    abilities: [
      {
        path: "/research-reports",
        title: "Research Reports",
        ask: "Published evidence-backed labour market research reports and key takeaways",
        etagPrefix: "research-reports",
        cacheControl: "public, max-age=60",
        async answer() {
          const reports = await listPublishedResearchReports(5, 0);
          if (reports.length === 0) return "# LabourLens Research Reports\n\nNo published reports yet.";
          const lines = ["# LabourLens Research Reports", ""];
          for (const r of reports) {
            lines.push(`- **${r.title_en}** (\`/reports/${r.slug}\`, ${r.period_start}–${r.period_end}): ${r.summary_en}`);
          }
          return lines.join("\n");
        },
        mcp: {
          tool: "get_research_reports",
          use: "for published grounded labour market research reports and LinkedIn summaries",
          description: "Returns latest published LabourLens research reports.",
          input: z.object({ limit: z.number().int().min(1).max(20).optional() }),
          async run(args) {
            const limit = typeof args.limit === "number" ? args.limit : 5;
            const reports = await listPublishedResearchReports(limit, 0);
            const lines = ["# LabourLens Research Reports", ""];
            for (const r of reports) {
              lines.push(`- ${r.title_en} (${r.slug}): ${r.summary_en}`);
            }
            return { text: lines.join("\n"), structured: { reports } };
          },
        },
      },
    ],
  },
};

export default researchReportsServer;
