import type { ServerModule } from "@aihot/backend/modules";
import { verifyServiceToken } from "@aihot/backend/admin/tokens";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  ensureDataApiPlans,
  queryDataCountries,
  queryDataIndices,
  queryDataSignals,
  recordDataApiUsage,
} from "./backend/service.ts";

async function requireDataToken(req: FastifyRequest, reply: FastifyReply): Promise<number | null> {
  reply.header("Cache-Control", "no-store");
  const auth = req.headers.authorization;
  const bearer = auth && /^Bearer\s+(.+)$/i.exec(auth)?.[1];
  const principal = await verifyServiceToken(bearer, req.id);
  if (!principal || !principal.tokenId) {
    await reply.code(401).send({ error: "unauthorized", detail: "Valid Bearer service token required." });
    return null;
  }
  return principal.tokenId;
}

export const dataApiServer: ServerModule = {
  name: "data-api",

  http(app) {
    app.get("/api/data/v1/plans", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=300");
      return { plans: await ensureDataApiPlans() };
    });

    app.get<{ Querystring: { limit?: string; category?: string } }>("/api/data/v1/signals", async (req, reply) => {
      const tokenId = await requireDataToken(req, reply);
      if (!tokenId) return;
      await recordDataApiUsage(tokenId, "/api/data/v1/signals");
      reply.header("Cache-Control", "no-store");
      return queryDataSignals({
        limit: req.query.limit ? Number(req.query.limit) : 25,
        category: req.query.category,
      });
    });

    app.get("/api/data/v1/indices", async (req, reply) => {
      const tokenId = await requireDataToken(req, reply);
      if (!tokenId) return;
      await recordDataApiUsage(tokenId, "/api/data/v1/indices");
      reply.header("Cache-Control", "no-store");
      return queryDataIndices();
    });

    app.get("/api/data/v1/countries", async (req, reply) => {
      const tokenId = await requireDataToken(req, reply);
      if (!tokenId) return;
      await recordDataApiUsage(tokenId, "/api/data/v1/countries");
      reply.header("Cache-Control", "no-store");
      return queryDataCountries();
    });
  },

  llms: () => ({
    api: [
      "- `GET /api/data/v1/signals`, `/api/data/v1/indices`, `/api/data/v1/countries` — Bearer-authenticated Data API",
    ],
    pages: ["- `/developers` — LabourLens Data API documentation and plans"],
  }),
};

export default dataApiServer;
