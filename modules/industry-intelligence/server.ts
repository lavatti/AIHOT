import { z } from "zod";
import type { ServerModule } from "@aihot/backend/modules";
import {
  getIndustryDossier,
  INDUSTRY_SEED,
  listIndustriesSummary,
  syncIndustryArticleTags,
} from "./backend/industries.ts";

export const industryIntelligenceServer: ServerModule = {
  name: "industry-intelligence",

  http(app) {
    app.get("/api/industries", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return listIndustriesSummary();
    });

    app.get<{ Params: { slug: string } }>("/api/industries/:slug", async (req, reply) => {
      const dossier = await getIndustryDossier(req.params.slug);
      if (!dossier) return reply.code(404).send({ error: "Industry not found" });
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return dossier;
    });
  },

  schedules: [
    {
      name: "industry-intelligence.sync",
      cron: "35 * * * *",
      missed: "skip",
      run: () => syncIndustryArticleTags(200),
    },
  ],

  sitemap: {
    async entries() {
      return [
        { loc: "/industries", changefreq: "daily", priority: 0.7, english: true },
        ...INDUSTRY_SEED.map((ind) => ({
          loc: `/industries/${ind.slug}`,
          changefreq: "daily",
          priority: 0.6,
          english: true,
        })),
      ];
    },
  },

  llms() {
    return {
      api: ["- `GET /api/industries` and `GET /api/industries/:slug` — Sector-level labour-market intelligence and recent signals"],
      pages: ["- `/industries` — Industry labour intelligence radar"],
    };
  },

  agent: {
    abilities: [
      {
        path: "/industries",
        title: "Industry Labour Intelligence",
        ask: "Hiring, layoff, and workforce signals grouped by industry sector",
        etagPrefix: "industry-intelligence",
        cacheControl: "public, max-age=60",
        async answer() {
          const { industries } = await listIndustriesSummary();
          const lines = ["# LabourLens Industry Intelligence", ""];
          for (const ind of industries) {
            lines.push(`- **${ind.name}** (\`${ind.slug}\`, ${ind.sector_group}): ${ind.article_count} signals — ${ind.description}`);
          }
          return lines.join("\n");
        },
        mcp: {
          tool: "get_industry_brief",
          use: "for sector-level labour market signals (tech, finance, healthcare, manufacturing, retail, energy, education, consulting)",
          description: "Returns summary of all industry sectors or detailed dossier for a specific sector slug.",
          input: z.object({ slug: z.string().optional() }),
          async run(args) {
            const slug = typeof args.slug === "string" && args.slug.trim() ? args.slug.trim() : null;
            if (slug) {
              const dossier = await getIndustryDossier(slug);
              if (!dossier) return { text: `Industry '${slug}' not found.`, structured: { found: false } };
              const lines = [
                `# ${dossier.industry.name} (${dossier.industry.sector_group})`,
                dossier.industry.description,
                "",
                ...dossier.articles.slice(0, 10).map((a) => `- [${a.title}](${a.url}) (${a.source_name})`),
              ];
              return { text: lines.join("\n"), structured: dossier as unknown as Record<string, unknown> };
            }
            const data = await listIndustriesSummary();
            const lines = ["# LabourLens Industry Intelligence", ""];
            for (const ind of data.industries) {
              lines.push(`- ${ind.name} (${ind.slug}): ${ind.article_count} signals`);
            }
            return { text: lines.join("\n"), structured: data as unknown as Record<string, unknown> };
          },
        },
      },
    ],
  },
};

export default industryIntelligenceServer;
