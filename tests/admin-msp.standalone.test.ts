import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { computeParamsHash } from "../packages/backend/src/admin/approvals.ts";
import { agentPrincipal, assertHuman, assertScope, ForbiddenError, hasScope } from "../packages/backend/src/admin/principal.ts";
import { redactSecrets } from "../packages/backend/src/audit.ts";

test("SecretRedactor masks tokens, passwords, webhooks, and Bearer headers", () => {
  const input = {
    actor: "mcp:ops:12345678",
    token: "aihot_adm_12345678.abcdef0123456789abcdef0123456789abcdef0123456789",
    nested: {
      webhookUrl: "https://open.feishu.cn/open-apis/bot/v2/hook/secret",
      authorization: "Bearer super-secret-jwt-token",
      safeField: "ok",
    },
    text: "Authorization: Bearer my-secret-token-value-12345",
  };
  const out = redactSecrets(input) as Record<string, unknown>;
  assert.equal(out.token, "[REDACTED]");
  assert.equal((out.nested as Record<string, unknown>).webhookUrl, "[REDACTED]");
  assert.equal((out.nested as Record<string, unknown>).authorization, "[REDACTED]");
  assert.equal((out.nested as Record<string, unknown>).safeField, "ok");
  assert.ok(!String(out.text).includes("my-secret-token-value-12345"));
});

test("agentPrincipal strips L0/L3 scopes and assertHuman blocks agents", () => {
  const p = agentPrincipal({
    id: 1,
    actor_label: "ops-bot",
    role: "agent_operator",
    scopes: ["sources:read", "iam:manage", "budgets:write", "approvals:decide", "*"],
    tenant_scope: null,
    token_prefix: "deadbeef",
  });
  assert.equal(p.actorType, "agent");
  assert.deepEqual(p.scopes, ["sources:read"]);
  assert.equal(hasScope(p, "sources:read"), true);
  assert.equal(hasScope(p, "iam:manage"), false);
  assert.throws(() => assertScope(p, "budgets:write"), ForbiddenError);
  assert.throws(() => assertHuman(p, "token creation"), ForbiddenError);
});

test("computeParamsHash is deterministic and sensitive to any parameter/target/action change", () => {
  const h1 = computeParamsHash("sources.update", "source:ilo", ["ilo"], { patch: { enabled: true, interval_minutes: 30 } });
  const h2 = computeParamsHash("sources.update", "source:ilo", ["ilo"], { patch: { interval_minutes: 30, enabled: true } });
  const h3 = computeParamsHash("sources.update", "source:ilo", ["ilo"], { patch: { enabled: false, interval_minutes: 30 } });
  const h4 = computeParamsHash("sources.update", "source:oecd", ["oecd"], { patch: { enabled: true, interval_minutes: 30 } });
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.notEqual(h1, h4);
});

test("stdio-bridge script has zero direct DB or pg-boss imports", () => {
  const src = readFileSync(path.resolve(import.meta.dirname, "../scripts/admin-mcp-bridge.ts"), "utf8");
  assert.ok(!/from\s+["']@aihot\/backend/.test(src));
  assert.ok(!/from\s+["'](?:pg-boss|postgres)/.test(src));
  assert.ok(!/process\.env\.DATABASE_URL/.test(src));
});
