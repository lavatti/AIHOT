import type { ServerModule } from "@aihot/backend/modules";
import { ogEtag, renderOg, type OgCard } from "@aihot/backend/media/og";
import { z } from "zod";
import { getLaborIndexDetail, INDEX_DEFINITIONS, listLaborIndices, recomputeLaborIndices } from "./backend/compute.ts";
import { getMacroAnchors } from "./backend/macro-anchors.ts";

const OG_CACHE_CONTROL = "public, max-age=300, s-maxage=3600, must-revalidate";

export const laborIndicesServer: ServerModule = {
  name: "labor-indices",

  http(app) {
    app.get("/api/indices", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return listLaborIndices();
    });

    app.get("/api/indices/macro-anchors", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=1800, stale-while-revalidate=3600");
      return getMacroAnchors();
    });

    app.get("/og/indices.png", async (req, reply) => {
      const { indices } = await listLaborIndices();
      const top = indices[0];
      const card: OgCard = {
        kicker: "LabourLens · Market Indices",
        title: "Labour Market Intelligence Indices",
        subtitle: indices.slice(0, 3).map((i) => `${i.name}: ${i.latest ? i.latest.value.toFixed(1) : "—"}`).join(" · "),
        meta: `${indices.length} deterministic rolling indices · LabourLens`,
        badge: top?.latest ? { value: `${top.latest.value.toFixed(1)}`, label: top.name } : null,
        accent: "teal",
        lang: "en",
      };
      const etag = ogEtag(card);
      if (req.headers["if-none-match"] === etag) {
        return reply.code(304).header("ETag", etag).header("Cache-Control", OG_CACHE_CONTROL).send();
      }
      const { png } = await renderOg(card);
      return reply.header("Content-Type", "image/png").header("ETag", etag).header("Cache-Control", OG_CACHE_CONTROL).send(png);
    });

    app.get<{ Params: { file: string } }>("/og/indices/:file", async (req, reply) => {
      const file = req.params.file;
      if (!file.endsWith(".png")) return reply.code(404).send({ error: "Not found" });
      const slug = file.slice(0, -4);
      if (!/^[a-z0-9-]+$/i.test(slug)) return reply.code(404).send({ error: "Not found" });
      const detail = await getLaborIndexDetail(slug);
      if (!detail) return reply.code(404).send({ error: "Index not found" });
      const latest = detail.series[0];
      const card: OgCard = {
        kicker: "LabourLens · Rolling Index (0–100)",
        title: detail.definition.name,
        subtitle: detail.definition.description,
        meta: latest ? `7d delta: ${latest.delta_7d >= 0 ? "+" : ""}${latest.delta_7d.toFixed(1)} · n=${latest.sample_size}` : "LabourLens",
        badge: latest ? { value: latest.value.toFixed(1), label: "/ 100" } : null,
        accent: "teal",
        lang: "en",
      };
      const etag = ogEtag(card);
      if (req.headers["if-none-match"] === etag) {
        return reply.code(304).header("ETag", etag).header("Cache-Control", OG_CACHE_CONTROL).send();
      }
      const { png } = await renderOg(card);
      return reply.header("Content-Type", "image/png").header("ETag", etag).header("Cache-Control", OG_CACHE_CONTROL).send(png);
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

  sitemap: {
    async entries() {
      return [
        { loc: "/indices", changefreq: "hourly", priority: 0.7, english: true },
        ...INDEX_DEFINITIONS.map((d) => ({
          loc: `/indices/${d.slug}`,
          changefreq: "hourly" as const,
          priority: 0.6,
          english: true,
        })),
      ];
    },
  },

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
