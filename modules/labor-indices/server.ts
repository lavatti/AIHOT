import type { ServerModule } from "@aihot/backend/modules";
import { z } from "zod";
import { getLaborIndexDetail, listLaborIndices, recomputeLaborIndices } from "./backend/compute.ts";

export const laborIndicesServer: ServerModule = {
  name: "labor-indices",

  http(app) {
    app.get("/api/indices", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return listLaborIndices();
    });

    app.get<{ Params: { slug: string } }>("/api/indices/:slug", async (req, reply) => {
      const detail = await getLaborIndexDetail(req.params.slug);
      if (!detail) return reply.code(404).send({ error: "Index not found" });
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return detail;
    });
  },

  schedules: [
    {
      name: "labor-indices.hourly",
      cron: "15 * * * *",
      missed: "skip",
      run: () => recomputeLaborIndices(),
    },
  ],

  agent: {
    abilities: [
      {
        path: "/indices",
        title: "Labour Market Indices",
        ask: "Current hiring momentum, layoff pressure, remote friction, and AI skills shift indices",
        etagPrefix: "labor-indices",
        cacheControl: "public, max-age=60",
        async answer() {
          const { indices } = await listLaborIndices();
          const lines = ["# LabourLens Market Indices", ""];
          for (const idx of indices) {
            const val = idx.latest ? `${idx.latest.value}/100 (7d Δ ${idx.latest.delta_7d >= 0 ? "+" : ""}${idx.latest.delta_7d}, n=${idx.latest.sample_size})` : "no snapshot yet";
            lines.push(`- **${idx.name}** (\`${idx.slug}\`): ${val} — ${idx.description}`);
          }
          return lines.join("\n");
        },
        mcp: {
          tool: "get_labor_indices",
          use: "for current labour market indices (hiring momentum, layoff pressure, remote friction, AI skills shift)",
          description: "Returns latest LabourLens market indices and methodology.",
          input: z.object({}),
          async run() {
            const data = await listLaborIndices();
            const lines = ["# LabourLens Market Indices", ""];
            for (const idx of data.indices) {
              const val = idx.latest ? `${idx.latest.value}/100` : "n/a";
              lines.push(`- ${idx.name} (${idx.slug}): ${val}`);
            }
            return { text: lines.join("\n"), structured: data };
          },
        },
      },
    ],
  },

  llms: () => ({
    api: ["- `GET /api/indices` and `GET /api/indices/:slug` — LabourLens market indices (0-100)"],
    pages: ["- `/indices` — Labour market indices dashboard"],
  }),
};

export default laborIndicesServer;
