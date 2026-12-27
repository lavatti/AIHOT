import type { ServerModule } from "@aihot/backend/modules";
import { getProfessionDetail, listProfessionsSummary } from "./backend/professions.ts";

export const professionIntelligenceServer: ServerModule = {
  name: "profession-intelligence",

  http(app) {
    app.get<{ Querystring: { days?: string } }>("/api/professions", async (req, reply) => {
      const days = Number(req.query.days ?? 30);
      reply.header("Cache-Control", "public, max-age=120, stale-while-revalidate=300");
      return listProfessionsSummary(days);
    });

    app.get<{ Params: { slug: string }; Querystring: { days?: string } }>("/api/professions/:slug", async (req, reply) => {
      const days = Number(req.query.days ?? 90);
      const detail = await getProfessionDetail(req.params.slug, days);
      if (!detail) return reply.code(404).send({ error: "Profession not found" });
      reply.header("Cache-Control", "public, max-age=120, stale-while-revalidate=300");
      return detail;
    });
  },

  sitemap: {
    async entries() {
      return [
        { loc: "/professions", changefreq: "daily", priority: 0.7, english: true },
      ];
    },
  },

  llms() {
    return {
      api: ["- `GET /api/professions?days=7|30|90` and `GET /api/professions/:slug` — O*NET-SOC 2019 role intelligence"],
      pages: ["- `/professions` — Role-by-role labour-market signals (O*NET-SOC codes)"],
    };
  },
};

export default professionIntelligenceServer;
