import type { ServerModule } from "@aihot/backend/modules";
import { hasScope } from "@aihot/backend/admin/principal";
import { verifyServiceToken } from "@aihot/backend/admin/tokens";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  checkRpmLimit,
  consumeDataApiQuota,
  ensureDataApiPlans,
  getDataApiKeyBinding,
  getTokenUsageSummary,
  queryDataCountries,
  queryDataIndices,
  queryDataSignals,
  recordDataApiError,
  type DataApiKeyBinding,
} from "./backend/service.ts";

async function authenticateDataRequest(
  req: FastifyRequest,
  reply: FastifyReply,
  endpoint: string,
  options: { consumeQuota?: boolean } = {},
): Promise<{ tokenId: number; binding: DataApiKeyBinding } | null> {
  reply.header("Cache-Control", "no-store");
  const auth = req.headers.authorization;
  const bearer = auth && /^Bearer\s+(.+)$/i.exec(auth)?.[1];
  const principal = await verifyServiceToken(bearer, req.id);
  if (!principal || !principal.tokenId) {
    await reply.code(401).send({ error: "unauthorized", detail: "Valid Bearer service token required." });
    return null;
  }
  if (!hasScope(principal, "data:read")) {
    await reply.code(403).send({ error: "forbidden", detail: "Token lacks required 'data:read' scope." });
    return null;
  }
  const binding = await getDataApiKeyBinding(principal.tokenId);
  if (!binding || !binding.enabled) {
    await reply.code(403).send({ error: "forbidden", detail: "Token is not bound to an active Data API plan." });
    return null;
  }
  if (options.consumeQuota !== false && !binding.allowed_endpoints.includes(endpoint)) {
    await reply.code(403).send({ error: "forbidden", detail: `Plan '${binding.plan_slug}' does not allow ${endpoint}.` });
    return null;
  }

  const rpm = checkRpmLimit(principal.tokenId, binding.rate_limit_rpm);
  reply.header("X-RateLimit-Limit", String(rpm.limit));
  reply.header("X-RateLimit-Remaining", String(rpm.remaining));
  reply.header("X-RateLimit-Reset", String(rpm.resetSeconds));
  if (!rpm.allowed) {
    reply.header("Retry-After", String(rpm.resetSeconds));
    await reply.code(429).send({
      error: "rate_limit_exceeded",
      detail: `Rate limit of ${rpm.limit} requests/minute exceeded.`,
      retryAfterSeconds: rpm.resetSeconds,
    });
    return null;
  }

  if (options.consumeQuota !== false) {
    const quota = await consumeDataApiQuota(principal.tokenId, endpoint, binding.monthly_quota);
    reply.header("X-RateLimit-Monthly-Limit", String(quota.limit));
    reply.header("X-RateLimit-Monthly-Remaining", String(quota.remaining));
    if (!quota.allowed) {
      reply.header("Retry-After", String(quota.resetSeconds));
      await reply.code(429).send({
        error: "quota_exceeded",
        detail: `Monthly quota of ${quota.limit} requests exceeded for plan '${binding.plan_slug}'.`,
        used: quota.used,
        limit: quota.limit,
        retryAfterSeconds: quota.resetSeconds,
      });
      return null;
    }
  }

  return { tokenId: principal.tokenId, binding };
}

export const dataApiServer: ServerModule = {
  name: "data-api",

  http(app) {
    app.get("/api/data/v1/plans", async (_req, reply) => {
      reply.header("Cache-Control", "public, max-age=300");
      return { plans: await ensureDataApiPlans() };
    });

    app.get("/api/data/v1/usage", async (req, reply) => {
      const auth = await authenticateDataRequest(req, reply, "/api/data/v1/usage", { consumeQuota: false });
      if (!auth) return;
      return getTokenUsageSummary(auth.tokenId, auth.binding);
    });

    app.get<{ Querystring: { limit?: string; category?: string } }>("/api/data/v1/signals", async (req, reply) => {
      const auth = await authenticateDataRequest(req, reply, "/api/data/v1/signals");
      if (!auth) return;
      try {
        return await queryDataSignals({
          limit: req.query.limit ? Number(req.query.limit) : 25,
          category: req.query.category,
        });
      } catch (err) {
        await recordDataApiError(auth.tokenId, "/api/data/v1/signals").catch(() => {});
        throw err;
      }
    });

    app.get("/api/data/v1/indices", async (req, reply) => {
      const auth = await authenticateDataRequest(req, reply, "/api/data/v1/indices");
      if (!auth) return;
      try {
        return await queryDataIndices();
      } catch (err) {
        await recordDataApiError(auth.tokenId, "/api/data/v1/indices").catch(() => {});
        throw err;
      }
    });

    app.get("/api/data/v1/countries", async (req, reply) => {
      const auth = await authenticateDataRequest(req, reply, "/api/data/v1/countries");
      if (!auth) return;
      try {
        return await queryDataCountries();
      } catch (err) {
        await recordDataApiError(auth.tokenId, "/api/data/v1/countries").catch(() => {});
        throw err;
      }
    });
  },

  llms: () => ({
    api: [
      "- `GET /api/data/v1/signals`, `/api/data/v1/indices`, `/api/data/v1/countries`, `/api/data/v1/usage` — Bearer-authenticated Data API with `data:read` scope, RPM, and monthly quota enforcement",
    ],
    pages: ["- `/developers` — LabourLens Data API documentation and plans"],
  }),
};

export default dataApiServer;
