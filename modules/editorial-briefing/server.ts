import { z } from "zod";
import type { ServerModule } from "@aihot/backend/modules";
import { ensureEditorialBrief, generateMissingBriefs } from "./backend/service.ts";

export const editorialBriefingServer: ServerModule = {
  name: "editorial-briefing",

  http(app) {
    app.get<{ Params: { articleId: string } }>("/api/editorial-briefs/:articleId", async (req, reply) => {
      const id = req.params.articleId.trim();
      if (!id || id.length > 120) return reply.code(400).send({ error: "Invalid article ID" });
      const record = await ensureEditorialBrief(id);
      if (!record) return reply.code(404).send({ error: "Briefing not found" });
      reply.header("Cache-Control", "public, max-age=300, stale-while-revalidate=600");
      return record;
    });
  },

  schedules: [
    {
      name: "editorial-briefing.generate",
      cron: "20 * * * *",
      missed: "skip",
      run: () => generateMissingBriefs(25),
    },
  ],

  llms() {
    return {
      api: ["- `GET /api/editorial-briefs/:articleId` — Structured editorial briefing (Confidence, Impact, Affected Groups, Key Takeaways, Impact Analysis, Action Checklist, LinkedIn Share Kit)"],
      pages: [],
    };
  },

  agent: {
    abilities: [
      {
        path: "/api/editorial-briefs",
        title: "Structured Editorial Briefings",
        ask: "Structured executive briefing with takeaways, impact analysis, and action checklist for a LabourLens article",
        etagPrefix: "editorial-briefing",
        cacheControl: "public, max-age=300",
        async answer() {
          return "Pass an articleId to the get_editorial_brief MCP tool or GET /api/editorial-briefs/:articleId.";
        },
        mcp: {
          tool: "get_editorial_brief",
          use: "for structured executive briefings of a specific LabourLens article (takeaways, impact, action checklist)",
          description: "Returns the structured editorial briefing for a given public article ID.",
          input: z.object({ articleId: z.string().min(1).max(120) }),
          async run(args) {
            const articleId = typeof args.articleId === "string" ? args.articleId.trim() : "";
            const record = articleId ? await ensureEditorialBrief(articleId) : null;
            if (!record) return { text: `Briefing for '${articleId}' not found.`, structured: { found: false } };
            const b = record.brief;
            const lines = [
              `# Editorial Brief (${b.confidence} · ${b.impactLevel} impact)`,
              `Affected: ${b.affectedGroups.join(", ")}`,
              "",
              b.executiveBrief,
              "",
              "## Key Takeaways",
              ...b.keyTakeaways.map((t, i) => `${i + 1}. ${t}`),
              "",
              "## Impact Analysis",
              b.impactAnalysis,
              "",
              "## Action Checklist",
              ...b.actionChecklist.map((a) => `- ${a}`),
            ];
            return { text: lines.join("\n"), structured: record as unknown as Record<string, unknown> };
          },
        },
      },
    ],
  },
};

export default editorialBriefingServer;
