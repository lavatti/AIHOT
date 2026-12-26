// Logto.io OIDC user authentication: PKCE S256 + HMAC-SHA256 signed httpOnly session cookie.
// Zero external dependencies; uses Node built-in node:crypto and global fetch.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config, credential } from "../config.ts";

export const USER_SESSION_COOKIE = "aihot_user";
export const USER_TX_COOKIE = "aihot_oidc_tx";
export const USER_SESSION_TTL_SECONDS = 7 * 86400;
export const USER_TX_TTL_SECONDS = 600;

export interface LogtoConfig {
  enabled: boolean;
  endpoint: string | null;
  appId: string | null;
  appSecret: string | null;
  redirectUri: string;
}

export interface LogtoUser {
  sub: string;
  name: string | null;
  email: string | null;
  picture: string | null;
}

export interface LogtoSessionPayload {
  user: LogtoUser;
  exp: number;
}

export interface LogtoTxPayload {
  state: string;
  codeVerifier: string;
  exp: number;
}

export function getLogtoConfig(
  envOverride?: Record<string, string | undefined>,
  siteUrlOverride?: string,
): LogtoConfig {
  const read = (name: string) => {
    if (envOverride) {
      const v = envOverride[name];
      return v && v.trim() !== "" ? v.trim() : null;
    }
    return credential("auth", name);
  };
  const endpoint = read("LOGTO_ENDPOINT")?.replace(/\/+$/, "") ?? null;
  const appId = read("LOGTO_APP_ID");
  const appSecret = read("LOGTO_APP_SECRET");
  const siteUrl = (siteUrlOverride ?? config.siteUrl).replace(/\/+$/, "");
  const redirectUri = read("LOGTO_REDIRECT_URI") ?? `${siteUrl}/api/auth/oidc/callback`;
  return {
    enabled: Boolean(endpoint && appId),
    endpoint,
    appId,
    appSecret,
    redirectUri,
  };
}

export function getUserSessionSecret(): string | null {
  return credential("auth", "SESSION_SECRET");
}

export function isHttpsSite(siteUrl?: string): boolean {
  return (siteUrl ?? config.siteUrl).startsWith("https://");
}

export function computeCodeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

export function generatePkce(): { state: string; codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = computeCodeChallenge(codeVerifier);
  const state = randomBytes(24).toString("base64url");
  return { state, codeVerifier, codeChallenge };
}

export function signToken(payload: unknown, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken<T extends { exp: number }>(
  token: string | undefined,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): T | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!body || !sig) return null;
  const expectedSig = createHmac("sha256", secret).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    if (!parsed || typeof parsed !== "object" || typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp)) {
      return null;
    }
    if (parsed.exp <= nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    try {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      // Ignore malformed unrelated cookies.
    }
  }
  return out;
}

export function formatUserCookie(name: string, value: string, maxAgeSeconds: number, secure: boolean): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

export function buildAuthorizationUrl(cfg: LogtoConfig, state: string, codeChallenge: string): string {
  if (!cfg.endpoint || !cfg.appId) throw new Error("Logto is not configured");
  const params = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: "openid profile email",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${cfg.endpoint}/oidc/auth?${params.toString()}`;
}

export async function exchangeCodeForUser(
  cfg: LogtoConfig,
  code: string,
  codeVerifier: string,
): Promise<LogtoUser> {
  if (!cfg.endpoint || !cfg.appId) throw new Error("Logto is not configured");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    code,
    code_verifier: codeVerifier,
  });
  if (cfg.appSecret) body.set("client_secret", cfg.appSecret);

  const tokenRes = await fetch(`${cfg.endpoint}/oidc/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: body.toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`Logto token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: unknown };
  if (typeof tokenJson.access_token !== "string" || !tokenJson.access_token) {
    throw new Error("Logto token response missing access_token");
  }

  const meRes = await fetch(`${cfg.endpoint}/oidc/me`, {
    headers: { authorization: `Bearer ${tokenJson.access_token}`, accept: "application/json" },
  });
  if (!meRes.ok) {
    throw new Error(`Logto userinfo failed (${meRes.status})`);
  }
  const me = (await meRes.json()) as Record<string, unknown>;
  if (typeof me.sub !== "string" || !me.sub) {
    throw new Error("Logto userinfo missing sub");
  }
  return {
    sub: me.sub,
    name: typeof me.name === "string" && me.name.trim() !== "" ? me.name : null,
    email: typeof me.email === "string" && me.email.trim() !== "" ? me.email : null,
    picture: typeof me.picture === "string" && me.picture.trim() !== "" ? me.picture : null,
  };
}
