import { z } from "zod";
import type { ServerModule } from "@aihot/backend/modules";
import {
  getUserSessionSecret,
  parseCookieHeader,
  USER_SESSION_COOKIE,
  verifyToken,
  type LogtoSessionPayload,
} from "@aihot/backend/auth/logto";
import { getReaderState, MAX_READ_IDS, MAX_STARRED_IDS, mergeAndSyncReaderState } from "./backend/state.ts";

const SyncBodySchema = z.object({
  starred: z.array(z.string().max(80)).max(MAX_STARRED_IDS).optional(),
  read: z.array(z.string().max(80)).max(MAX_READ_IDS).optional(),
});

function authenticatedSub(cookieHeader: string | undefined): string | null {
  const secret = getUserSessionSecret();
  if (!secret) return null;
  const cookies = parseCookieHeader(cookieHeader);
  const session = verifyToken<LogtoSessionPayload>(cookies[USER_SESSION_COOKIE], secret);
  return session?.user?.sub ?? null;
}

export const personalIntelligenceServer: ServerModule = {
  name: "personal-intelligence",

  http(app) {
    app.get("/api/me/state", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const sub = authenticatedSub(req.headers.cookie);
      if (!sub) return reply.code(401).send({ error: "Authentication required" });
      return getReaderState(sub);
    });

    app.post("/api/me/state/sync", async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const sub = authenticatedSub(req.headers.cookie);
      if (!sub) return reply.code(401).send({ error: "Authentication required" });
      const parsed = SyncBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: "Invalid sync payload" });
      return mergeAndSyncReaderState(sub, parsed.data);
    });
  },
};

export default personalIntelligenceServer;
