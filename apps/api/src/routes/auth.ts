// Public OIDC user authentication routes (/api/auth/oidc/*) powered by Logto.
// Kept separate from admin-auth.ts (/api/auth/login, /api/auth/logout, /api/auth/password).
import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  buildAuthorizationUrl,
  exchangeCodeForUser,
  formatUserCookie,
  generatePkce,
  getLogtoConfig,
  getUserSessionSecret,
  isHttpsSite,
  parseCookieHeader,
  signToken,
  USER_SESSION_COOKIE,
  USER_SESSION_TTL_SECONDS,
  USER_TX_COOKIE,
  USER_TX_TTL_SECONDS,
  verifyToken,
  type LogtoSessionPayload,
  type LogtoTxPayload,
} from "@aihot/backend/auth/logto";
import { sendProblem } from "../http/respond.ts";

function statesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function registerUserAuth(app: FastifyInstance) {
  app.get("/api/auth/oidc/session", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const cfg = getLogtoConfig();
    if (!cfg.enabled) return { enabled: false, user: null };
    const secret = getUserSessionSecret();
    if (!secret) return { enabled: true, user: null };
    const cookies = parseCookieHeader(req.headers.cookie);
    const session = verifyToken<LogtoSessionPayload>(cookies[USER_SESSION_COOKIE], secret);
    return { enabled: true, user: session ? session.user : null };
  });

  app.get("/api/auth/oidc/login", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const cfg = getLogtoConfig();
    const secret = getUserSessionSecret();
    if (!cfg.enabled || !secret) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "User authentication is not enabled." });
    }
    const { state, codeVerifier, codeChallenge } = generatePkce();
    const tx: LogtoTxPayload = {
      state,
      codeVerifier,
      exp: Math.floor(Date.now() / 1000) + USER_TX_TTL_SECONDS,
    };
    reply.header("Set-Cookie", formatUserCookie(USER_TX_COOKIE, signToken(tx, secret), USER_TX_TTL_SECONDS, isHttpsSite()));
    return reply.redirect(buildAuthorizationUrl(cfg, state, codeChallenge), 302);
  });

  app.get("/api/auth/oidc/callback", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const cfg = getLogtoConfig();
    const secret = getUserSessionSecret();
    if (!cfg.enabled || !secret) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "User authentication is not enabled." });
    }
    const q = (req.query ?? {}) as Record<string, unknown>;
    const code = typeof q.code === "string" ? q.code : "";
    const state = typeof q.state === "string" ? q.state : "";
    const cookies = parseCookieHeader(req.headers.cookie);
    const tx = verifyToken<LogtoTxPayload>(cookies[USER_TX_COOKIE], secret);
    const secure = isHttpsSite();
    const clearTx = formatUserCookie(USER_TX_COOKIE, "", 0, secure);

    if (!code || !state || !tx || !statesEqual(state, tx.state)) {
      reply.header("Set-Cookie", clearTx);
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "Invalid or expired OIDC state." });
    }

    try {
      const user = await exchangeCodeForUser(cfg, code, tx.codeVerifier);
      const session: LogtoSessionPayload = {
        user,
        exp: Math.floor(Date.now() / 1000) + USER_SESSION_TTL_SECONDS,
      };
      reply.header("Set-Cookie", [
        clearTx,
        formatUserCookie(USER_SESSION_COOKIE, signToken(session, secret), USER_SESSION_TTL_SECONDS, secure),
      ]);
      return reply.redirect("/more", 302);
    } catch (error) {
      req.log.warn({ err: error }, "logto oidc callback failed");
      reply.header("Set-Cookie", clearTx);
      return sendProblem(req, reply, { status: 502, code: "oidc_error", detail: "Authentication provider exchange failed." });
    }
  });

  app.post("/api/auth/oidc/logout", async (_req, reply) => {
    reply.header("Cache-Control", "no-store");
    reply.header("Set-Cookie", formatUserCookie(USER_SESSION_COOKIE, "", 0, isHttpsSite()));
    return { ok: true };
  });
}
