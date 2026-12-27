import type { ServerModule } from "@aihot/backend/modules";
import { z } from "zod";
import { COUNTRY_SEED, getCountryDossier, listCountriesSummary, syncCountryArticleTags } from "./backend/countries.ts";

export const countryIntelligenceServer: ServerModule = {
  name: "country-intelligence",

  http(app) {
    app.get("/api/countries", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return listCountriesSummary();
    });

    app.get<{ Params: { code: string } }>("/api/countries/:code", async (req, reply) => {
      const dossier = await getCountryDossier(req.params.code);
      if (!dossier) return reply.code(404).send({ error: "Country not found" });
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return dossier;
    });
  },

  schedules: [
    {
      name: "country-intelligence.sync",
      cron: "25 * * * *",
      missed: "skip",
      run: () => syncCountryArticleTags(200),
    },
  ],

  sitemap: {
    async entries() {
      return [
        { loc: "/countries", changefreq: "daily", priority: 0.7, english: true },
        ...COUNTRY_SEED.map((c) => ({
          loc: `/countries/${c.code.toLowerCase()}`,
          changefreq: "daily" as const,
          priority: 0.6,
          english: true,
        })),
      ];
    },
  },

  agent: {
    abilities: [
      {
        path: "/countries",
        title: "Country Labour Intelligence",
        ask: "Labour market signals and publications grouped by country/region",
        etagPrefix: "country-intelligence",
        cacheControl: "public, max-age=60",
        async answer() {
          const { countries } = await listCountriesSummary();
          const lines = ["# Country Labour Intelligence", ""];
          for (const c of countries) {
            lines.push(`- **${c.name}** (${c.code}, ${c.region}): ${c.article_count} signals`);
          }
          return lines.join("\n");
        },
        mcp: {
          tool: "get_country_brief",
          use: "for country-level labour market briefs and signal counts",
          description: "Returns country labour market overview or a specific country dossier when code is provided.",
          input: z.object({ code: z.string().optional() }),
          async run(args) {
            if (typeof args.code === "string" && args.code.trim()) {
              const dossier = await getCountryDossier(args.code.trim());
              if (!dossier) return { text: `Country ${args.code} not found.`, structured: { found: false } };
              const lines = [
                `# ${dossier.country.name} (${dossier.country.code})`,
                `Region: ${dossier.country.region} | Currency: ${dossier.country.currency} | Recent signals: ${dossier.articles.length}`,
                "",
                ...dossier.articles.slice(0, 10).map((a) => `- ${a.title} (${a.timeline_at.slice(0, 10)})`),
              ];
              return { text: lines.join("\n"), structured: dossier };
            }
            const data = await listCountriesSummary();
            const lines = ["# Country Labour Intelligence", ""];
            for (const c of data.countries) lines.push(`- ${c.name} (${c.code}): ${c.article_count} signals`);
            return { text: lines.join("\n"), structured: data };
          },
        },
      },
    ],
  },

  llms: () => ({
    api: ["- `GET /api/countries` and `GET /api/countries/:code` — Country labour intelligence dossiers"],
    pages: ["- `/countries` — Country labour market directory"],
  }),
};

export default countryIntelligenceServer;
