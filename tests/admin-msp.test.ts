import "./setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { buildApp } from "../apps/api/src/app.ts";
import { withIdempotency } from "../packages/backend/src/admin/approvals.ts";
import { ApprovalRequiredError, ForbiddenError, ValidationError } from "../packages/backend/src/admin/principal.ts";
import { AdminService } from "../packages/backend/src/admin/service.ts";
import { verifyServiceToken } from "../packages/backend/src/admin/tokens.ts";
import { audit, Conflict } from "../packages/backend/src/audit.ts";
import { config } from "../packages/backend/src/config.ts";
import { closeDb, sql } from "../packages/backend/src/db.ts";
import { stopBoss } from "../packages/backend/src/jobs/queue.ts";
import type { Principal } from "@aihot/contracts/admin";

const HUMAN: Principal = {
  actor: "admin:owner-test",
  actorType: "human",
  role: "super_admin",
  scopes: ["*"],
  tenantScope: null,
};

after(async () => {
  await stopBoss();
  await closeDb();
});

test("NEG-01 & Token Lifecycle: create once, hash-only, immediate revocation without restart", async () => {
  const created = await AdminService.createToken(HUMAN, {
    actorLabel: "test-agent-neg01",
    scopes: ["ops:read", "sources:read", "sources:draft"],
    ttlDays: 7,
    reason: "NEG-01 test",
  });
  assert.ok(created.plaintextToken.startsWith("aihot_adm_"));

  const [dbRow] = await sql<Array<{ token_hash: string; revoked_at: Date | null }>>`
    SELECT token_hash, revoked_at FROM service_tokens WHERE id = ${created.token.id}
  `;
  assert.ok(dbRow && dbRow.token_hash !== created.plaintextToken);
  assert.equal(dbRow.revoked_at, null);

  const verified = await verifyServiceToken(created.plaintextToken);
  assert.equal(verified?.actorType, "agent");
  assert.equal(verified?.tokenId, created.token.id);

  await AdminService.revokeToken(HUMAN, created.token.id, "Immediate revoke test");
  const afterRevoke = await verifyServiceToken(created.plaintextToken);
  assert.equal(afterRevoke, null);
});

test("NEG-02: Privilege escalation, L0/L3 denial, and self-approval are blocked and audited", async () => {
  await assert.rejects(
    () => AdminService.createToken(HUMAN, { actorLabel: "bad-agent", scopes: ["iam:manage"] }),
    ValidationError,
  );

  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "test-agent-neg02",
    scopes: ["sources:read", "sources:write", "approvals:read"],
    ttlDays: 1,
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;

  await assert.rejects(
    () => AdminService.updateBudget(agent, "llm", { perMinute: 1, perHour: 1, perDay: 1, reason: "escalate" }),
    ForbiddenError,
  );
  await assert.rejects(
    () => AdminService.createToken(agent, { actorLabel: "escalated", scopes: ["ops:read"] }),
    ForbiddenError,
  );

  const dry = await AdminService.updateSource(agent, "nonexistent", {
    patch: { enabled: false },
    version: "1",
    reason: "prepare self-approval test",
  }, { dryRun: true }) as { approval?: { approvalId: string } };
  assert.ok(dry.approval?.approvalId);

  await assert.rejects(
    () => AdminService.decideApproval(agent, dry.approval!.approvalId, "approved", "self-approve"),
    ForbiddenError,
  );

  const rejectedLogs = await AdminService.listAudit(HUMAN, { actor: agent.actor, result: "rejected", page: 1 });
  assert.ok(rejectedLogs.rows.some((r) => r.action === "approvals.decide" && r.result === "rejected"));
});

test("L1 draft, L2 approval_id flow, NEG-03 replay, and NEG-04 parameter/actor tampering", async () => {
  const issuedA = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-a",
    scopes: ["sources:read", "sources:draft", "sources:write", "approvals:read"],
  });
  const issuedB = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-b",
    scopes: ["sources:read", "sources:write"],
  });
  const agentA = (await verifyServiceToken(issuedA.plaintextToken))!;
  const agentB = (await verifyServiceToken(issuedB.plaintextToken))!;

  const sourceId = `test-msp-${Date.now()}`;
  const created = await AdminService.createSource(agentA, {
    id: sourceId,
    name: "Test MSP Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: false,
  }) as unknown as { source: { id: string } };
  assert.equal(created.source.id, sourceId);
  const detail = await AdminService.sourceDetail(agentA, sourceId);
  const version = new Date(detail!.source.updated_at).toISOString();

  // Direct L2 without approval_id fails with 428 ApprovalRequiredError
  await assert.rejects(
    () => AdminService.updateSource(agentA, sourceId, { patch: { enabled: true }, version, reason: "enable" }),
    ApprovalRequiredError,
  );

  // Step 1: dry_run creates pending_human approval
  const payload = { patch: { enabled: true }, version, reason: "enable source" };
  const dry = await AdminService.updateSource(agentA, sourceId, payload, { dryRun: true }) as { approval?: { approvalId: string } };
  const approvalId = dry.approval!.approvalId;

  // Step 2: Human approves
  const approved = await AdminService.decideApproval(HUMAN, approvalId, "approved", "Looks safe");
  assert.equal(approved?.status, "approved");

  // NEG-04a: Parameter tampering fails
  await assert.rejects(
    () => AdminService.updateSource(agentA, sourceId, { patch: { enabled: false }, version, reason: "tampered" }, { approvalId }),
    ValidationError,
  );

  // NEG-04b: Different agent fails
  await assert.rejects(
    () => AdminService.updateSource(agentB, sourceId, payload, { approvalId }),
    ForbiddenError,
  );

  // Step 3: Exact retry succeeds and sets used_at atomically
  await AdminService.updateSource(agentA, sourceId, payload, { approvalId });
  const [aprRow] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${approvalId}`;
  assert.ok(aprRow?.used_at instanceof Date);

  // NEG-03: Replay fails with 409 Conflict
  await assert.rejects(
    () => AdminService.updateSource(agentA, sourceId, payload, { approvalId }),
    Conflict,
  );
});

test("NEG-06: PostgreSQL audit_log permissions & fail-closed ROLLBACK", async () => {
  // Verify non-owner app role cannot UPDATE, DELETE, or TRUNCATE audit_log, while INSERT/SELECT succeed
  await sql.unsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aihot_app_roletest') THEN
        CREATE ROLE aihot_app_roletest NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
      END IF;
    END $$;
  `);
  await sql.unsafe(`GRANT USAGE ON SCHEMA public TO aihot_app_roletest`);
  await sql.unsafe(`GRANT SELECT, INSERT ON audit_log TO aihot_app_roletest`);
  await sql.unsafe(`GRANT USAGE, SELECT ON SEQUENCE audit_log_id_seq TO aihot_app_roletest`);
  await sql.unsafe(`REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM aihot_app_roletest`);

  const [owner] = await sql<Array<{ tableowner: string }>>`SELECT tableowner FROM pg_tables WHERE tablename = 'audit_log'`;
  assert.notEqual(owner?.tableowner, "aihot_app_roletest");

  await sql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL ROLE aihot_app_roletest`);
    await tx`INSERT INTO audit_log (actor, actor_type, action, subject, reason, result) VALUES ('role-test', 'human', 'test.insert', 'test:1', 'ok', 'success')`;
    const rows = await tx`SELECT count(*)::int AS n FROM audit_log WHERE actor = 'role-test'`;
    assert.ok(rows[0]!.n >= 1);
  });
  for (const stmt of [
    `UPDATE audit_log SET reason = 'tampered' WHERE actor = 'role-test'`,
    `DELETE FROM audit_log WHERE actor = 'role-test'`,
    `TRUNCATE audit_log`,
  ]) {
    await assert.rejects(
      () => sql.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL ROLE aihot_app_roletest`);
        await tx.unsafe(stmt);
      }),
      /permission denied/i,
    );
  }

  // Fail-closed rollback: if audit() inside TX throws, domain mutation rolls back
  const srcId = `test-failclosed-${Date.now()}`;
  await assert.rejects(async () => {
    await sql.begin(async (tx) => {
      await tx`INSERT INTO sources (id, name, kind, config, tier, participation_mode, interval_minutes, enabled)
                VALUES (${srcId}, 'FailClosed', 'rss', '{}'::jsonb, 'T2', 'editorial', 60, false)`;
      // Force audit failure via invalid result violating CHECK/NOT NULL (null actor)
      await audit(null as unknown as string, "test.fail", `source:${srcId}`, "fail", null, null, { db: tx });
    });
  });
  const [gone] = await sql<Array<{ id: string }>>`SELECT id FROM sources WHERE id = ${srcId}`;
  assert.equal(gone, undefined);
});

test("NEG-07 & NEG-08: Idempotency conflict and partial execution rollback", async () => {
  await assert.rejects(async () => {
    await withIdempotency("agent:test", "test.op", "key-1", "hash-a", async () => ({ ok: true }));
    await withIdempotency("agent:test", "test.op", "key-1", "hash-b", async () => ({ ok: true }));
  }, Conflict);

  const srcId = `test-neg08-${Date.now()}`;
  await assert.rejects(async () => {
    await sql.begin(async (tx) => {
      await tx`INSERT INTO sources (id, name, kind, config, tier, participation_mode, interval_minutes, enabled)
                VALUES (${srcId}, 'Partial', 'rss', '{}'::jsonb, 'T2', 'editorial', 60, false)`;
      throw new Error("Simulated mid-batch failure");
    });
  });
  const [gone] = await sql<Array<{ id: string }>>`SELECT id FROM sources WHERE id = ${srcId}`;
  assert.equal(gone, undefined);
});

test("HTTP & MCP Contract + NEG-05 Isolation: /api/mcp (public) vs /api/admin/mcp (authenticated)", async () => {
  const prevEnabled = config.adminMcpEnabled;
  config.adminMcpEnabled = true;
  const app = await buildApp();
  try {
    // 1. Unauthenticated /api/admin/mcp -> 401
    const unauth = await app.inject({
      method: "POST",
      url: "/api/admin/mcp",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    });
    assert.equal(unauth.statusCode, 401);

    // 2. Public /api/mcp has 0 admin tools
    const pubList = await app.inject({
      method: "POST",
      url: "/api/mcp",
      headers: { host: new URL(config.siteUrl).host, "content-type": "application/json", accept: "application/json, text/event-stream" },
      payload: { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    });
    assert.equal(pubList.statusCode, 200);
    assert.ok(!pubList.body.includes("sources.create") && !pubList.body.includes("ops.overview"));

    // 3. Authenticated /api/admin/mcp exposes only scoped tools & executes ops.overview
    const issued = await AdminService.createToken(HUMAN, {
      actorLabel: "mcp-contract-bot",
      scopes: ["ops:read", "sources:read"],
    });
    const listRes = await app.inject({
      method: "POST",
      url: "/api/admin/mcp",
      headers: {
        authorization: `Bearer ${issued.plaintextToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} },
    });
    assert.equal(listRes.statusCode, 200);
    assert.ok(listRes.body.includes("ops.overview"));
    assert.ok(listRes.body.includes("sources.list"));
    assert.ok(!listRes.body.includes("models.switch"));
    assert.ok(!listRes.body.includes("iam.manage_token"));

    const callRes = await app.inject({
      method: "POST",
      url: "/api/admin/mcp",
      headers: {
        authorization: `Bearer ${issued.plaintextToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "ops.overview", arguments: {} } },
    });
    assert.equal(callRes.statusCode, 200);
    assert.ok(callRes.body.includes("dbOk"));

    // 4. Revoke token -> immediate 401 on /api/admin/mcp without restart
    await AdminService.revokeToken(HUMAN, issued.token.id, "Contract revoke");
    const afterRevoke = await app.inject({
      method: "POST",
      url: "/api/admin/mcp",
      headers: {
        authorization: `Bearer ${issued.plaintextToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 5, method: "tools/list", params: {} },
    });
    assert.equal(afterRevoke.statusCode, 401);
  } finally {
    config.adminMcpEnabled = prevEnabled;
    await app.close();
  }
});
