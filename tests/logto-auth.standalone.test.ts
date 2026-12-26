import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  buildAuthorizationUrl,
  computeCodeChallenge,
  formatUserCookie,
  generatePkce,
  getLogtoConfig,
  parseCookieHeader,
  signToken,
  verifyToken,
  type LogtoSessionPayload,
} from "@aihot/backend/auth/logto";

const TEST_SECRET = "test-session-secret-for-logto-unit-tests-0123456789";

test("Logto config is disabled by default when LOGTO_ENDPOINT or LOGTO_APP_ID are unset", () => {
  const empty = getLogtoConfig({}, "https://example.com");
  assert.equal(empty.enabled, false);
  assert.equal(empty.endpoint, null);
  assert.equal(empty.appId, null);
  assert.equal(empty.redirectUri, "https://example.com/api/auth/oidc/callback");

  const onlyEndpoint = getLogtoConfig({ LOGTO_ENDPOINT: "https://auth.example.com/" }, "https://example.com");
  assert.equal(onlyEndpoint.enabled, false);
  assert.equal(onlyEndpoint.endpoint, "https://auth.example.com");

  const configured = getLogtoConfig(
    { LOGTO_ENDPOINT: "https://auth.example.com/", LOGTO_APP_ID: "app_123", LOGTO_APP_SECRET: "sec_456" },
    "https://example.com/",
  );
  assert.equal(configured.enabled, true);
  assert.equal(configured.endpoint, "https://auth.example.com");
  assert.equal(configured.appId, "app_123");
  assert.equal(configured.appSecret, "sec_456");
  assert.equal(configured.redirectUri, "https://example.com/api/auth/oidc/callback");

  const authUrl = new URL(buildAuthorizationUrl(configured, "st_1", "ch_1"));
  assert.equal(authUrl.origin, "https://auth.example.com");
  assert.equal(authUrl.pathname, "/oidc/auth");
  assert.equal(authUrl.searchParams.get("scope"), "openid profile email");
  assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
  assert.equal(authUrl.searchParams.get("code_challenge"), "ch_1");
  assert.equal(authUrl.searchParams.get("state"), "st_1");
});

test("PKCE S256 verifier and challenge generation", () => {
  const { state, codeVerifier, codeChallenge } = generatePkce();
  assert.ok(state.length >= 24);
  assert.ok(codeVerifier.length >= 40);
  const expectedChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  assert.equal(codeChallenge, expectedChallenge);
  assert.equal(computeCodeChallenge(codeVerifier), expectedChallenge);
});

test("signed session cookie round-trip, tamper rejection, and expiry rejection", () => {
  const now = 1_700_000_000;
  const payload: LogtoSessionPayload = {
    user: { sub: "user_1", name: "Alice", email: "alice@example.com", picture: "https://example.com/a.png" },
    exp: now + 3600,
  };
  const token = signToken(payload, TEST_SECRET);
  const verified = verifyToken<LogtoSessionPayload>(token, TEST_SECRET, now);
  assert.deepEqual(verified, payload);

  // Tampered payload
  const [body, sig] = token.split(".");
  const tamperedBody = Buffer.from(JSON.stringify({ ...payload, user: { ...payload.user, sub: "admin" } }), "utf8").toString("base64url");
  assert.equal(verifyToken(`${tamperedBody}.${sig}`, TEST_SECRET, now), null);

  // Tampered signature
  assert.equal(verifyToken(`${body}.${sig!.slice(0, -1)}X`, TEST_SECRET, now), null);

  // Wrong secret
  assert.equal(verifyToken(token, "wrong-secret", now), null);

  // Expired token
  assert.equal(verifyToken(token, TEST_SECRET, now + 3600), null);
  assert.equal(verifyToken(token, TEST_SECRET, now + 7200), null);

  // Cookie header formatting and parsing round-trip
  const cookieLine = formatUserCookie("aihot_user", token, 3600, true);
  assert.match(cookieLine, /HttpOnly/);
  assert.match(cookieLine, /SameSite=Lax/);
  assert.match(cookieLine, /Path=\//);
  assert.match(cookieLine, /; Secure$/);
  const parsed = parseCookieHeader(cookieLine.split(";")[0]);
  assert.equal(parsed.aihot_user, token);
});
