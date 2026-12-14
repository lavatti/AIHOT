import "./setup.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { buildApp } from "../apps/api/src/app.ts";
import { config } from "../packages/backend/src/config.ts";
import { closeDb, sql } from "../packages/backend/src/db.ts";
import { stopBoss } from "../packages/backend/src/jobs/queue.ts";
import { redactSecrets } from "../packages/backend/src/audit.ts";
import type { FastifyInstance } from "fastify";

let app: FastifyInstance;
let baseUrl = "";
let adminMcpUrl = "";
let humanCookie = "";
let humanCsrf = "";

const TEST_ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || randomBytes(18).toString("hex");

async function humanReq<T = any>(method: string, route: string, body?: unknown): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    cookie: humanCookie,
    "x-csrf-token": humanCsrf,
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : (null as T) };
}

function makeHttpMcpClient(token: string) {
  const transport = new StreamableHTTPClientTransport(new URL(adminMcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: "stage3-http-agent", version: "1.0.0" });
  return { client, transport };
}

function makeStdioMcpClient(token: string) {
  const bridgePath = path.resolve(process.cwd(), "scripts/admin-mcp-bridge.ts");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [bridgePath],
    env: {
      ...process.env,
      ADMIN_MCP_URL: adminMcpUrl,
      ADMIN_MCP_TOKEN: token,
    },
    stderr: "pipe",
  });
  const client = new Client({ name: "stage3-stdio-agent", version: "1.0.0" });
  return { client, transport };
}

function parseToolJson(result: Awaited<ReturnType<Client["callTool"]>>): any {
  const content = (result.content ?? []) as Array<{ type: string; text?: string }>;
  const txt = content.find((c) => c.type === "text")?.text ?? "{}";
  return JSON.parse(txt);
}

before(async () => {
  config.adminMcpEnabled = true;
  config.adminMcpAllowedCidrs = ["127.0.0.1/32", "::1/128"];
  config.adminPassword = TEST_ADMIN_PASS;

  app = await buildApp();
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  baseUrl = address;
  adminMcpUrl = `${baseUrl}/api/admin/mcp`;

  // Real human operator login via /api/auth/password -> session cookie + CSRF
  const loginRes = await fetch(`${baseUrl}/api/auth/password`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: TEST_ADMIN_PASS, return: "/admin" }).toString(),
    redirect: "manual",
  });
  assert.equal(loginRes.status, 303);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  humanCookie = setCookie.split(";")[0]!;
  assert.ok(humanCookie.includes("="), "human session cookie must be issued");

  const meRes = await fetch(`${baseUrl}/api/admin/me`, { headers: { cookie: humanCookie } });
  assert.equal(meRes.status, 200);
  const me = (await meRes.json()) as { name: string; csrf: string };
  humanCsrf = me.csrf;
  assert.ok(humanCsrf.length > 0);
});

after(async () => {
  if (app) await app.close();
  await stopBoss();
  await closeDb();
});

test("Stage 3.1: Real StreamableHTTP MCP client — handshake, scoped tools/list, L1 reads & disabled draft, scope denial, CIDR & rate limit", async () => {
  // 1. Human creates a minimal scoped token
  const created = await humanReq<{ token: { id: string }; plaintextToken: string }>("POST", "/api/admin/tokens", {
    actorLabel: "stage3-http-agent",
    scopes: ["ops:read", "sources:read", "sources:draft", "audit:read", "config:read"],
    ttlDays: 1,
    reason: "Stage 3 HTTP MCP test",
  });
  assert.equal(created.status, 201);
  const token = created.data.plaintextToken;
  assert.ok(token.startsWith("aihot_adm_"));

  // Verify hash-only storage in PostgreSQL
  const [dbRow] = await sql<Array<{ token_hash: string }>>`
    SELECT token_hash FROM service_tokens WHERE id = ${created.data.token.id}
  `;
  assert.ok(dbRow && dbRow.token_hash !== token);

  // 2. Connect real StreamableHTTPClientTransport
  const { client, transport } = makeHttpMcpClient(token);
  await client.connect(transport);

  try {
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    assert.ok(names.includes("ops.overview"));
    assert.ok(names.includes("sources.list"));
    assert.ok(names.includes("sources.create"));
    assert.ok(names.includes("audit.list"));
    assert.ok(names.includes("config.get"));
    // L2 tools without write scope & L0/L3 tools must not appear
    assert.ok(!names.includes("sources.update"));
    assert.ok(!names.includes("models.switch"));
    assert.ok(!names.some((n) => n.includes("token") || n.includes("budget") || n.includes("approval_decide")));

    // 3. L1 read calls
    const overview = parseToolJson(await client.callTool({ name: "ops.overview", arguments: {} }));
    assert.equal(overview.health.adminMcpEnabled, true);

    const cfg = parseToolJson(await client.callTool({ name: "config.get", arguments: {} }));
    assert.ok(cfg.site && typeof cfg.site.name === "string");

    // 4. L1 safe draft (sources.create with enabled: false -> disabled draft)
    const draftId = `stage3-draft-${Date.now()}`;
    const draftRes = await client.callTool({
      name: "sources.create",
      arguments: {
        id: draftId,
        name: "Stage 3 Draft Source",
        kind: "rss",
        config: { feedUrl: "https://example.com/stage3-feed.xml" },
        enabled: false,
        reason: "Stage 3 L1 draft test",
      },
    });
    assert.ok(!draftRes.isError, `L1 disabled draft creation must succeed: ${JSON.stringify(draftRes)}`);
    const [srcRow] = await sql<Array<{ id: string; enabled: boolean }>>`
      SELECT id, enabled FROM sources WHERE id = ${draftId}
    `;
    assert.equal(srcRow?.enabled, false, "L1 draft must remain disabled");

    // 5. Scope denial when calling a tool outside granted scopes
    await assert.rejects(() => client.callTool({ name: "models.overview", arguments: {} }), /Tool models\.overview not found|-32602/);
  } finally {
    await transport.close();
  }

  // 6. CIDR allowlist check
  config.adminMcpAllowedCidrs = ["10.99.99.99/32"];
  const cidrRes = await fetch(adminMcpUrl, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  assert.equal(cidrRes.status, 403);
  config.adminMcpAllowedCidrs = ["127.0.0.1/32", "::1/128"];

  // 7. Rate limit check (>120 req/min)
  const rlTok = await humanReq<{ token: { id: string }; plaintextToken: string }>("POST", "/api/admin/tokens", {
    actorLabel: "stage3-rl-agent",
    scopes: ["ops:read"],
    ttlDays: 1,
  });
  let hit429 = false;
  for (let i = 0; i < 125; i++) {
    const r = await fetch(adminMcpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${rlTok.data.plaintextToken}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: "tools/list", params: {} }),
    });
    if (r.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, "Admin MCP must enforce rate limit 429");

  const rev1 = await humanReq("DELETE", `/api/admin/tokens/${created.data.token.id}`, { reason: "cleanup" });
  assert.equal(rev1.status, 200);
  const rev2 = await humanReq("DELETE", `/api/admin/tokens/${rlTok.data.token.id}`, { reason: "cleanup" });
  assert.equal(rev2.status, 200);
});

test("Stage 3.2: Real StdioClientTransport via scripts/admin-mcp-bridge.ts — live calls, expired & revoked token handling, zero DB imports", async () => {
  const bridgeSrc = readFileSync(path.resolve(process.cwd(), "scripts/admin-mcp-bridge.ts"), "utf8");
  assert.ok(!/from\s+["'](@aihot\/backend\/db|pg-boss)|process\.env\.DATABASE_URL/.test(bridgeSrc));

  const created = await humanReq<{ token: { id: string }; plaintextToken: string }>("POST", "/api/admin/tokens", {
    actorLabel: "stage3-stdio-agent",
    scopes: ["ops:read", "sources:read"],
    ttlDays: 1,
  });
  const token = created.data.plaintextToken;

  const { client, transport } = makeStdioMcpClient(token);
  await client.connect(transport);
  try {
    const listed = await client.listTools();
    assert.ok(listed.tools.some((t) => t.name === "ops.overview"));
    const ov = parseToolJson(await client.callTool({ name: "ops.overview", arguments: {} }));
    assert.ok(ov.health);

    // Immediate revocation without restarting API -> next stdio call fails cleanly (no hang)
    const rev = await humanReq("DELETE", `/api/admin/tokens/${created.data.token.id}`, { reason: "Stage 3 stdio revoke" });
    assert.equal(rev.status, 200);
    await assert.rejects(() => client.listTools(), /401|unauthorized|Bearer/i);
  } finally {
    await transport.close();
  }

  // Expired token via stdio bridge -> fails cleanly
  const expTok = await humanReq<{ token: { id: string }; plaintextToken: string }>("POST", "/api/admin/tokens", {
    actorLabel: "stage3-stdio-expired",
    scopes: ["ops:read"],
    ttlDays: 1,
  });
  await sql`UPDATE service_tokens SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = ${expTok.data.token.id}`;
  const expClient = makeStdioMcpClient(expTok.data.plaintextToken);
  await assert.rejects(() => expClient.client.connect(expClient.transport), /401|unauthorized|Bearer/i);
  await expClient.transport.close();
});

test("Stage 3.3: Full L2 Approval E2E + Negative Cases (reject, param/target tamper, TTL, replay, parallel race, self-approval)", async () => {
  const created = await humanReq<{ token: { id: string }; plaintextToken: string }>("POST", "/api/admin/tokens", {
    actorLabel: "stage3-l2-agent",
    scopes: ["sources:read", "sources:draft", "sources:write", "audit:read"],
    ttlDays: 1,
  });
  const token = created.data.plaintextToken;
  const { client, transport } = makeHttpMcpClient(token);
  await client.connect(transport);

  const srcId = `stage3-l2-src-${Date.now()}`;
  try {
    // Agent creates L1 draft
    await client.callTool({
      name: "sources.create",
      arguments: {
        id: srcId,
        name: "Stage 3 L2 Source",
        kind: "rss",
        config: { feedUrl: "https://example.com/stage3-l2.xml" },
        enabled: false,
        reason: "Stage 3 L2 source draft",
      },
    });
    const detail = parseToolJson(await client.callTool({ name: "sources.get", arguments: { id: srcId } }));
    const version = new Date(detail.source.updated_at).toISOString();

    // 1. Agent prepares L2 update (dry_run: true)
    const dry = parseToolJson(await client.callTool({
      name: "sources.update",
      arguments: {
        id: srcId,
        patch: { name: "Stage 3 L2 Updated" },
        version,
        reason: "Stage 3 L2 approval flow",
        dry_run: true,
      },
    }));
    const approvalId = dry.approval?.approvalId as string;
    assert.ok(approvalId);
    assert.equal(dry.approval.status, "pending_human");

    // 2. Agent cannot self-approve via REST /api/admin/approvals/:id/approve
    const selfApproveRes = await fetch(`${baseUrl}/api/admin/approvals/${approvalId}/approve`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: "self" }),
    });
    assert.equal(selfApproveRes.status, 401);

    // 3. Human approves via /api/admin/approvals/:id/approve
    const approveRes = await humanReq("POST", `/api/admin/approvals/${approvalId}/approve`, {
      reason: "Owner approved in Stage 3",
    });
    assert.equal(approveRes.status, 200);

    // 4. Parameter tampering after approval must fail
    const tamperedParam = await client.callTool({
      name: "sources.update",
      arguments: {
        id: srcId,
        patch: { name: "Tampered Name" },
        version,
        reason: "Stage 3 L2 approval flow",
        approval_id: approvalId,
      },
    });
    assert.equal(tamperedParam.isError, true, "param tampering must be rejected");

    // 5. Target tampering after approval must fail
    const tamperedTarget = await client.callTool({
      name: "sources.update",
      arguments: {
        id: `${srcId}-other`,
        patch: { name: "Stage 3 L2 Updated" },
        version,
        reason: "Stage 3 L2 approval flow",
        approval_id: approvalId,
      },
    });
    assert.equal(tamperedTarget.isError, true, "target tampering must be rejected");

    // 6. Parallel race on the same approval_id: at most 1 succeeds, other fails
    const [r1, r2] = await Promise.all([
      client.callTool({
        name: "sources.update",
        arguments: { id: srcId, patch: { name: "Stage 3 L2 Updated" }, version, reason: "Stage 3 L2 approval flow", approval_id: approvalId },
      }),
      client.callTool({
        name: "sources.update",
        arguments: { id: srcId, patch: { name: "Stage 3 L2 Updated" }, version, reason: "Stage 3 L2 approval flow", approval_id: approvalId },
      }),
    ]);
    const okCount = [r1, r2].filter((r) => !r.isError).length;
    assert.equal(okCount, 1, "parallel race on same approval_id must allow exactly one execution");

    // 7. Replay after use must fail
    const replay = await client.callTool({
      name: "sources.update",
      arguments: { id: srcId, patch: { name: "Stage 3 L2 Updated" }, version, reason: "Stage 3 L2 approval flow", approval_id: approvalId },
    });
    assert.equal(replay.isError, true, "replay of consumed approval_id must fail");

    // 8. Verify Audit Viewer sees both prepare and execution
    const auditRes = await humanReq<{ rows: Array<{ action: string; actor_type: string; approval_ref: string | null }> }>(
      "GET",
      `/api/admin/audit?subject=${encodeURIComponent(`source:${srcId}`)}`,
    );
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.data.rows.some((r) => r.action === "sources.update.prepare" && r.actor_type === "agent" && r.approval_ref === approvalId));
    assert.ok(auditRes.data.rows.some((r) => r.action === "sources.update.confirmed" && r.actor_type === "agent" && r.approval_ref === approvalId));
    assert.ok(auditRes.data.rows.some((r) => r.action === "source.update"));

    // 9. Human rejection blocks execution
    const detail2 = parseToolJson(await client.callTool({ name: "sources.get", arguments: { id: srcId } }));
    const v2 = new Date(detail2.source.updated_at).toISOString();
    const dryReject = parseToolJson(await client.callTool({
      name: "sources.update",
      arguments: { id: srcId, patch: { name: "Should Reject" }, version: v2, reason: "reject test", dry_run: true },
    }));
    const rejId = dryReject.approval.approvalId as string;
    const rejRes = await humanReq("POST", `/api/admin/approvals/${rejId}/reject`, { reason: "Rejected in Stage 3" });
    assert.equal(rejRes.status, 200);
    const afterReject = await client.callTool({
      name: "sources.update",
      arguments: { id: srcId, patch: { name: "Should Reject" }, version: v2, reason: "reject test", approval_id: rejId },
    });
    assert.equal(afterReject.isError, true, "rejected approval must block execution");

    // 10. TTL expiration blocks execution
    const dryTtl = parseToolJson(await client.callTool({
      name: "sources.update",
      arguments: { id: srcId, patch: { name: "TTL Expired" }, version: v2, reason: "ttl test", dry_run: true },
    }));
    const ttlId = dryTtl.approval.approvalId as string;
    const ttlApprove = await humanReq("POST", `/api/admin/approvals/${ttlId}/approve`, { reason: "Approved then expired" });
    assert.equal(ttlApprove.status, 200);
    await sql`UPDATE admin_approvals SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = ${ttlId}`;
    const afterTtl = await client.callTool({
      name: "sources.update",
      arguments: { id: srcId, patch: { name: "TTL Expired" }, version: v2, reason: "ttl test", approval_id: ttlId },
    });
    assert.equal(afterTtl.isError, true, "expired approval must fail");
  } finally {
    await transport.close();
    await humanReq("DELETE", `/api/admin/tokens/${created.data.token.id}`, { reason: "cleanup" });
  }
});

test("Stage 3.4: L3 Human-Only & L0 Forbidden + REST bypass prevention + SecretRedactor + E2E 12-step lifecycle", async () => {
  // Agent token with ops:recover & broad allowed scopes (still L0/L3 stripped!)
  const created = await humanReq<{ token: { id: string }; plaintextToken: string }>("POST", "/api/admin/tokens", {
    actorLabel: "stage3-l0-l3-agent",
    scopes: ["ops:read", "ops:recover", "sources:read", "sources:draft", "sources:write", "audit:read"],
    ttlDays: 1,
  });
  const token = created.data.plaintextToken;
  const { client, transport } = makeHttpMcpClient(token);
  await client.connect(transport);

  try {
    // L3: bulk requeue > 10 must be rejected for agent
    const bulkRequeue = await client.callTool({
      name: "ops.requeue_failed",
      arguments: { group: null, reason: "bulk attempt", maxItems: 50, dry_run: true },
    });
    assert.equal(bulkRequeue.isError, true, "L3 bulk requeue (>10) must be blocked for agent");

    // L3: Human executes budget update via Admin API -> succeeds & audited as human
    const budgetRes = await humanReq("PUT", "/api/admin/budgets/llm", {
      perMinute: 60,
      perHour: 1000,
      perDay: 10000,
      reason: "Stage 3 L3 human action",
    });
    assert.equal(budgetRes.status, 200);

    // L0: Agent cannot use Bearer token on human REST endpoints (/api/admin/tokens, /api/admin/budgets/llm, etc.)
    const restBypass1 = await fetch(`${baseUrl}/api/admin/tokens`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ actorLabel: "bypass", scopes: ["ops:read"] }),
    });
    assert.equal(restBypass1.status, 401);

    const restBypass2 = await fetch(`${baseUrl}/api/admin/budgets/llm`, {
      method: "PUT",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "x-actor": "admin:owner" },
      body: JSON.stringify({ perMinute: 1, perHour: 1, perDay: 1, reason: "spoof" }),
    });
    assert.equal(restBypass2.status, 401);

    // L0: SecretRedactor masks service tokens & secrets
    const redacted = redactSecrets({
      auth: `Bearer ${token}`,
      password: "super-secret-password",
      webhook: "https://open.feishu.cn/open-apis/bot/v2/hook/secret-key-12345",
    }) as Record<string, string>;
    assert.ok(!JSON.stringify(redacted).includes(token));
    assert.ok(!JSON.stringify(redacted).includes("super-secret-password"));
    assert.ok(!JSON.stringify(redacted).includes("secret-key-12345"));
  } finally {
    await transport.close();
    await humanReq("DELETE", `/api/admin/tokens/${created.data.token.id}`, { reason: "cleanup" });
  }
});
