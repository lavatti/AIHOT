import "./setup.ts";
import assert from "node:assert/strict";
import http from "node:http";
import { after, test } from "node:test";
import { buildApp } from "../apps/api/src/app.ts";
import { computeParamsHash, consumeApproval, withIdempotency } from "../packages/backend/src/admin/approvals.ts";
import { ApprovalRequiredError, ForbiddenError, ValidationError } from "../packages/backend/src/admin/principal.ts";
import { AdminService } from "../packages/backend/src/admin/service.ts";
import { getStaticConfigPayload, invalidateConfigCache, loadActiveConfig } from "../packages/backend/src/site/registry.ts";
import { siteMeta } from "../packages/backend/src/site/meta.ts";
import { updateSource } from "../packages/backend/src/admin/sources.ts";
import { verifyServiceToken } from "../packages/backend/src/admin/tokens.ts";
import { audit, Conflict } from "../packages/backend/src/audit.ts";
import { config } from "../packages/backend/src/config.ts";
import { closeDb, sql } from "../packages/backend/src/db.ts";
import { modelSources } from "../packages/backend/src/editorial/models.ts";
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

    // 3b. Authenticated /api/admin/mcp exposes scoped prompts & returns PRE-CHECK/POST-CHECK prompt text
    const promptsList = await app.inject({
      method: "POST",
      url: "/api/admin/mcp",
      headers: {
        authorization: `Bearer ${issued.plaintextToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 41, method: "prompts/list", params: {} },
    });
    assert.equal(promptsList.statusCode, 200);
    assert.ok(promptsList.body.includes("admin.health-and-triage"));
    assert.ok(!promptsList.body.includes("admin.l2-prepare-change"));

    const promptGet = await app.inject({
      method: "POST",
      url: "/api/admin/mcp",
      headers: {
        authorization: `Bearer ${issued.plaintextToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      payload: { jsonrpc: "2.0", id: 42, method: "prompts/get", params: { name: "admin.health-and-triage" } },
    });
    assert.equal(promptGet.statusCode, 200);
    assert.ok(promptGet.body.includes("STEP 1 (PRE-CHECK)"));
    assert.ok(promptGet.body.includes("STEP 3 (SELF-CHECK)"));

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

test("F1a: Business mutation failure inside execute(tx) does not burn approval or write .confirmed audit", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-f1a",
    scopes: ["sources:read", "sources:draft", "sources:write", "approvals:read"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const sourceId = `test-f1a-${Date.now()}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "F1a Original Name",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: false,
  });

  const detail = await AdminService.sourceDetail(agent, sourceId);
  const v1 = new Date(detail!.source.updated_at).toISOString();
  const payload = { patch: { enabled: true }, version: v1, reason: "f1a enable" };

  const dry = await AdminService.updateSource(agent, sourceId, payload, { dryRun: true }) as { approval?: { approvalId: string } };
  const approvalId = dry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, approvalId, "approved", "Approve F1a");

  // Simulate concurrent version drift so updateSource throws Conflict inside execute(tx)
  const [drifted] = await sql<Array<{ updated_at: Date }>>`
    UPDATE sources SET updated_at = updated_at + interval '5 seconds' WHERE id = ${sourceId} RETURNING updated_at
  `;
  assert.notEqual(new Date(drifted!.updated_at).toISOString(), v1);

  await assert.rejects(
    () => AdminService.updateSource(agent, sourceId, payload, { approvalId }),
    Conflict,
  );

  const [aprAfterFail] = await sql<Array<{ status: string; used_at: Date | null }>>`
    SELECT status, used_at FROM admin_approvals WHERE id = ${approvalId}
  `;
  assert.equal(aprAfterFail?.status, "approved");
  assert.equal(aprAfterFail?.used_at, null);

  const confirmedLogs = await sql<Array<{ id: number }>>`
    SELECT id FROM audit_log WHERE approval_ref = ${approvalId} AND action = 'sources.update.confirmed'
  `;
  assert.equal(confirmedLogs.length, 0);

  // Restore original version and verify the exact same approval_id is still usable on valid retry
  await sql`UPDATE sources SET updated_at = ${v1}::timestamptz WHERE id = ${sourceId}`;
  await AdminService.updateSource(agent, sourceId, payload, { approvalId });

  const [aprAfterRetry] = await sql<Array<{ used_at: Date | null }>>`
    SELECT used_at FROM admin_approvals WHERE id = ${approvalId}
  `;
  assert.ok(aprAfterRetry?.used_at instanceof Date);
  const confirmedAfterRetry = await sql<Array<{ id: number }>>`
    SELECT id FROM audit_log WHERE approval_ref = ${approvalId} AND action = 'sources.update.confirmed'
  `;
  assert.equal(confirmedAfterRetry.length, 1);
});

test("F1b: Audit/idempotency write failure after domain mutation rolls back source name and approval used_at", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-f1b",
    scopes: ["sources:read", "sources:draft", "sources:write", "approvals:read"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const sourceId = `test-f1b-${Date.now()}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "F1b Original Name",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: false,
  });

  const detail = await AdminService.sourceDetail(agent, sourceId);
  const version = new Date(detail!.source.updated_at).toISOString();
  const payload = { patch: { name: "F1b Mutated Should Rollback" }, version, reason: "f1b rollback" };

  const dry = await AdminService.updateSource(agent, sourceId, payload, { dryRun: true }) as { approval?: { approvalId: string } };
  const approvalId = dry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, approvalId, "approved", "Approve F1b");

  const subject = `source:${sourceId}`;
  const paramsHash = computeParamsHash("sources.update", subject, [sourceId], payload);
  const idemKey = `f1b-idem-${Date.now()}`;

  await assert.rejects(async () => {
    await withIdempotency(agent.actor, "sources.update", idemKey, paramsHash, async (tx) => {
      await consumeApproval(approvalId, agent, {
        action: "sources.update",
        subject,
        targetIds: [sourceId],
        payload,
      }, tx);
      const updated = await updateSource(sourceId, payload, agent.actor, tx);
      assert.equal(updated?.name, "F1b Mutated Should Rollback");
      // Force audit_log failure (NULL actor violates NOT NULL) after domain mutation & consumeApproval
      await audit(null as unknown as string, "sources.update.confirmed", subject, "forced fail", null, { approvalId }, { db: tx });
      return updated;
    });
  });

  const [srcRow] = await sql<Array<{ name: string }>>`SELECT name FROM sources WHERE id = ${sourceId}`;
  assert.equal(srcRow?.name, "F1b Original Name");

  const [aprRow] = await sql<Array<{ status: string; used_at: Date | null }>>`
    SELECT status, used_at FROM admin_approvals WHERE id = ${approvalId}
  `;
  assert.equal(aprRow?.status, "approved");
  assert.equal(aprRow?.used_at, null);

  const [idemRow] = await sql<Array<{ idempotency_key: string }>>`
    SELECT idempotency_key FROM admin_idempotency_keys WHERE actor = ${agent.actor} AND idempotency_key = ${idemKey}
  `;
  assert.equal(idemRow, undefined);
});

test("F1c: Concurrent consumption of same approval_id allows exactly 1 success and 1 failure", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-f1c",
    scopes: ["sources:read", "sources:draft", "sources:write", "approvals:read"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const sourceId = `test-f1c-${Date.now()}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "F1c Concurrent Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: false,
  });

  const detail = await AdminService.sourceDetail(agent, sourceId);
  const version = new Date(detail!.source.updated_at).toISOString();
  const payload = { patch: { enabled: true }, version, reason: "f1c concurrent" };

  const dry = await AdminService.updateSource(agent, sourceId, payload, { dryRun: true }) as { approval?: { approvalId: string } };
  const approvalId = dry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, approvalId, "approved", "Approve F1c");

  const settled = await Promise.allSettled([
    AdminService.updateSource(agent, sourceId, payload, { approvalId }),
    AdminService.updateSource(agent, sourceId, payload, { approvalId }),
  ]);

  const fulfilled = settled.filter((r) => r.status === "fulfilled");
  const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0]!.reason instanceof Conflict);

  const [aprRow] = await sql<Array<{ used_at: Date | null }>>`
    SELECT used_at FROM admin_approvals WHERE id = ${approvalId}
  `;
  assert.ok(aprRow?.used_at instanceof Date);
});

test("withIdempotency afterCommit gating & concurrent retry serialization", async () => {
  // 1. Without idempotencyKey: afterCommit runs once on commit
  let noKeyAfterCommit = 0;
  const resNoKey = await withIdempotency(
    "agent:idem-test",
    "test.after_commit",
    undefined,
    "hash-nokey",
    async () => ({ ok: true, n: 1 }),
    { afterCommit: () => { noKeyAfterCommit += 1; } },
  );
  assert.deepEqual(resNoKey, { ok: true, n: 1 });
  assert.equal(noKeyAfterCommit, 1);

  // 2. With idempotencyKey: afterCommit runs on first commit, skipped on replay
  const key = `idem-ac-${Date.now()}`;
  let withKeyExec = 0;
  let withKeyAfterCommit = 0;
  const first = await withIdempotency(
    "agent:idem-test",
    "test.after_commit",
    key,
    "hash-1",
    async () => { withKeyExec += 1; return { ok: true, seq: withKeyExec }; },
    { afterCommit: () => { withKeyAfterCommit += 1; } },
  );
  const replay = await withIdempotency(
    "agent:idem-test",
    "test.after_commit",
    key,
    "hash-1",
    async () => { withKeyExec += 1; return { ok: true, seq: withKeyExec }; },
    { afterCommit: () => { withKeyAfterCommit += 1; } },
  );
  assert.deepEqual(first, { ok: true, seq: 1 });
  assert.deepEqual(replay, { ok: true, seq: 1 });
  assert.equal(withKeyExec, 1);
  assert.equal(withKeyAfterCommit, 1);

  // 3. Rollback skips afterCommit
  let rollbackAfterCommit = 0;
  await assert.rejects(
    () => withIdempotency(
      "agent:idem-test",
      "test.after_commit",
      `idem-rb-${Date.now()}`,
      "hash-rb",
      async () => { throw new Error("boom"); },
      { afterCommit: () => { rollbackAfterCommit += 1; } },
    ),
    /boom/,
  );
  assert.equal(rollbackAfterCommit, 0);

  // 4. Concurrent idempotent retries serialize on advisory lock and return cached response without Conflict
  const concKey = `idem-conc-${Date.now()}`;
  let concExec = 0;
  let concAfterCommit = 0;
  const [c1, c2] = await Promise.all([
    withIdempotency(
      "agent:idem-test",
      "test.after_commit",
      concKey,
      "hash-conc",
      async (tx) => {
        concExec += 1;
        await tx`SELECT pg_sleep(0.05)`;
        return { ok: true, exec: concExec };
      },
      { afterCommit: () => { concAfterCommit += 1; } },
    ),
    withIdempotency(
      "agent:idem-test",
      "test.after_commit",
      concKey,
      "hash-conc",
      async () => {
        concExec += 1;
        return { ok: true, exec: concExec };
      },
      { afterCommit: () => { concAfterCommit += 1; } },
    ),
  ]);
  assert.equal(concExec, 1);
  assert.equal(concAfterCommit, 1);
  assert.deepEqual(c1, c2);

  // 5. afterCommit error is logged and swallowed so committed DB work does not return 500
  const errKey = `idem-ac-err-${Date.now()}`;
  const resErr = await withIdempotency(
    "agent:idem-test",
    "test.after_commit",
    errKey,
    "hash-err",
    async () => ({ committed: true }),
    { afterCommit: () => { throw new Error("post-commit cache failure"); } },
  );
  assert.deepEqual(resErr, { committed: true });
});

test("AdminService.requeueFailed enforces maxItems limit", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-requeue",
    scopes: ["ops:recover", "sources:draft"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const suffix = Date.now();
  const sourceId = `test-req-src-${suffix}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "Requeue Test Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: false,
  });

  const errGroup = "test-requeue-group";
  for (let i = 0; i < 12; i++) {
    const aid = `req-${suffix}-${i}`;
    await sql`
      INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at, processing_state, processing_error)
      VALUES (${aid}, ${sourceId}, ${aid}, ${`https://example.com/${aid}`}, ${aid}, now(), now(), 'failed', ${errGroup})
    `;
  }

  // > 10 is L3 human-only for agents
  await assert.rejects(
    () => AdminService.requeueFailed(agent, { group: errGroup, reason: "too many", maxItems: 11 }),
    ForbiddenError,
  );

  // maxItems: 3 requeues at most 3 articles
  const dry = await AdminService.requeueFailed(agent, { group: errGroup, reason: "requeue 3", maxItems: 3 }, { dryRun: true }) as { approval?: { approvalId: string } };
  const approvalId = dry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, approvalId, "approved", "Approve requeue 3");

  const res = await AdminService.requeueFailed(agent, { group: errGroup, reason: "requeue 3", maxItems: 3 }, { approvalId }) as { requeued: number };
  assert.equal(res.requeued, 3);

  const [counts] = await sql<Array<{ failed: number; queued: number }>>`
    SELECT count(*) FILTER (WHERE processing_state = 'failed')::int AS failed,
           count(*) FILTER (WHERE processing_state = 'new')::int AS queued
    FROM articles WHERE source_id = ${sourceId}
  `;
  assert.equal(counts?.failed, 9);
  assert.equal(counts?.queued, 3);
});

test("Non-sources.update L2 withTx paths: switchModel & setVisibility", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-l2-paths",
    scopes: ["models:read", "models:write", "content:read", "content:write", "sources:draft"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;

  // 1. switchModel: L2 execute + afterCommit cache invalidation + rollback on invalid model
  const switchPayload = { capability: "prefilter", model: "default", reason: "l2 switch test" };
  const dryModel = await AdminService.switchModel(agent, "prefilter", "default", "l2 switch test", { dryRun: true }) as { approval?: { approvalId: string } };
  const modelAprId = dryModel.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, modelAprId, "approved", "Approve switchModel");

  await AdminService.switchModel(agent, switchPayload.capability, switchPayload.model, switchPayload.reason, { approvalId: modelAprId });
  const sourcesAfterSwitch = await modelSources();
  assert.equal(sourcesAfterSwitch.prefilter?.source, "admin");
  assert.equal(sourcesAfterSwitch.prefilter?.model, "default");

  // Rollback: unknown model inside execute(tx) does not burn approval
  const badDry = await AdminService.switchModel(agent, "prefilter", "nonexistent-model-xyz", "bad switch", { dryRun: true }) as { approval?: { approvalId: string } };
  const badAprId = badDry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, badAprId, "approved", "Approve bad switch");
  await assert.rejects(
    () => AdminService.switchModel(agent, "prefilter", "nonexistent-model-xyz", "bad switch", { approvalId: badAprId }),
    /unknown model/,
  );
  const [badAprRow] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${badAprId}`;
  assert.equal(badAprRow?.used_at, null);

  // Restore prefilter to env/default
  await AdminService.switchModel(HUMAN, "prefilter", null, "cleanup switch test");

  // 2. setVisibility: L2 execution + rollback on stale version
  const suffix = Date.now();
  const sourceId = `test-vis-src-${suffix}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "Visibility Test Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: false,
  });
  const articleId = `vis-art-${suffix}`;
  await sql`
    INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
    VALUES (${articleId}, ${sourceId}, ${articleId}, ${`https://example.com/${articleId}`}, 'Visibility Test', now(), now())
  `;
  await sql`
    INSERT INTO publications (article_id, title, source_id, channel, url, discovered_at, timeline_at, sort_at, eligible, selected, visible_after, visibility, score)
    VALUES (${articleId}, 'Visibility Test', ${sourceId}, 'news', ${`https://example.com/${articleId}`}, now(), now(), now(), true, true, now(), 'public', 80)
  `;

  // Stale version fails and does not burn approval
  const staleDry = await AdminService.setVisibility(agent, articleId, { visibility: "withdrawn", reason: "stale test", version: 99 }, { dryRun: true }) as { approval?: { approvalId: string } };
  const staleAprId = staleDry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, staleAprId, "approved", "Approve stale test");
  await assert.rejects(
    () => AdminService.setVisibility(agent, articleId, { visibility: "withdrawn", reason: "stale test", version: 99 }, { approvalId: staleAprId }),
    Conflict,
  );
  const [staleAprRow] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${staleAprId}`;
  assert.equal(staleAprRow?.used_at, null);

  // Valid version succeeds atomically
  const visDry = await AdminService.setVisibility(agent, articleId, { visibility: "summary-only", reason: "valid vis test", version: 0 }, { dryRun: true }) as { approval?: { approvalId: string } };
  const visAprId = visDry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, visAprId, "approved", "Approve valid vis");
  await AdminService.setVisibility(agent, articleId, { visibility: "summary-only", reason: "valid vis test", version: 0 }, { approvalId: visAprId });

  const [overrideRow] = await sql<Array<{ visibility: string; version: number }>>`
    SELECT visibility, version FROM editorial_overrides WHERE article_id = ${articleId}
  `;
  assert.equal(overrideRow?.visibility, "summary-only");
  assert.equal(overrideRow?.version, 1);
});

test("AdminService.createSource scope & enabled=false default for agents", async () => {
  const draftOnlyIssued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-draft-only",
    scopes: ["sources:read", "sources:draft"],
  });
  const draftOnlyAgent = (await verifyServiceToken(draftOnlyIssued.plaintextToken))!;

  const suffix = Date.now();
  const omittedId = `test-src-omit-${suffix}`;
  await AdminService.createSource(draftOnlyAgent, {
    id: omittedId,
    name: "Omitted Enabled Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${omittedId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
  });
  const [row] = await sql<Array<{ enabled: boolean }>>`SELECT enabled FROM sources WHERE id = ${omittedId}`;
  assert.equal(row?.enabled, false);

  // enabled: true without sources:write must fail with ForbiddenError
  await assert.rejects(
    () => AdminService.createSource(draftOnlyAgent, {
      id: `test-src-en-forbid-${suffix}`,
      name: "Forbidden Enabled Source",
      kind: "rss",
      config: { feedUrl: `https://example.com/forbid-${suffix}.xml` },
      tier: "T2",
      participation_mode: "editorial",
      interval_minutes: 60,
      enabled: true,
    }, { dryRun: true }),
    ForbiddenError,
  );

  // With sources:write, enabled: true goes through L2 and creates enabled source
  const writeIssued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-src-write",
    scopes: ["sources:read", "sources:draft", "sources:write"],
  });
  const writeAgent = (await verifyServiceToken(writeIssued.plaintextToken))!;
  const enabledId = `test-src-en-${suffix}`;
  const input = {
    id: enabledId,
    name: "Approved Enabled Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${enabledId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
    enabled: true,
    reason: "create enabled source",
  };
  const dry = await AdminService.createSource(writeAgent, input, { dryRun: true }) as { approval?: { approvalId: string } };
  const aprId = dry.approval!.approvalId;
  await AdminService.decideApproval(HUMAN, aprId, "approved", "Approve enabled source");
  await AdminService.createSource(writeAgent, input, { approvalId: aprId });
  const [enRow] = await sql<Array<{ enabled: boolean }>>`SELECT enabled FROM sources WHERE id = ${enabledId}`;
  assert.equal(enRow?.enabled, true);
});

test("AdminService.requeueFailed rejects NaN, 0, negative, and non-integer maxItems", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-requeue-guard",
    scopes: ["ops:recover"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  for (const bad of [Number.NaN, 0, -1, 1.5]) {
    await assert.rejects(
      () => AdminService.requeueFailed(agent, { group: null, reason: "bad maxItems", maxItems: bad }),
      ValidationError,
    );
  }
});

test("AdminService.fetchNow cooldown, missing source null, and idempotent retry within 60s", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-fetch-now",
    scopes: ["sources:read", "sources:draft", "sources:run"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const suffix = Date.now();

  // 1. Missing source returns null and does NOT set cooldown
  const missingId = `missing-fetch-${suffix}`;
  const dryMiss1 = await AdminService.fetchNow(agent, missingId, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, dryMiss1.approval!.approvalId, "approved", "Fetch missing 1");
  const missRes1 = await AdminService.fetchNow(agent, missingId, { approvalId: dryMiss1.approval!.approvalId });
  assert.equal(missRes1, null);

  const dryMiss2 = await AdminService.fetchNow(agent, missingId, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, dryMiss2.approval!.approvalId, "approved", "Fetch missing 2");
  const missRes2 = await AdminService.fetchNow(agent, missingId, { approvalId: dryMiss2.approval!.approvalId });
  assert.equal(missRes2, null);

  // 2. Existing source: unapproved call (rollback) does NOT set cooldown; approved call sets cooldown;
  //    idempotent retry within 60s returns cached response; fresh call within 60s hits ValidationError cooldown.
  const sourceId = `test-fetch-src-${suffix}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "FetchNow Test Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
  });

  await assert.rejects(
    () => AdminService.fetchNow(agent, sourceId, { approvalId: "apr_nonexistent" }),
    ApprovalRequiredError,
  );

  const idemKey = `fetch-idem-${suffix}`;
  const dryOk = await AdminService.fetchNow(agent, sourceId, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, dryOk.approval!.approvalId, "approved", "Approve fetch");
  const firstRes = await AdminService.fetchNow(agent, sourceId, { approvalId: dryOk.approval!.approvalId, idempotencyKey: idemKey });
  assert.ok(firstRes && "jobId" in firstRes);

  // Idempotent retry within 60s must return cached response instead of failing cooldown
  const dryRetry = await AdminService.fetchNow(agent, sourceId, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, dryRetry.approval!.approvalId, "approved", "Unused retry approval");
  const cachedRes = await AdminService.fetchNow(agent, sourceId, { approvalId: dryRetry.approval!.approvalId, idempotencyKey: idemKey });
  assert.deepEqual(cachedRes, firstRes);

  // Fresh non-idempotent call within 60s must fail with ValidationError cooldown and NOT burn dryRetry's approval
  await assert.rejects(
    () => AdminService.fetchNow(agent, sourceId, { approvalId: dryRetry.approval!.approvalId }),
    ValidationError,
  );
  const [unusedApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${dryRetry.approval!.approvalId}`;
  assert.equal(unusedApr?.used_at, null);
});

test("AdminService.rerunContent: unapproved presentation skips HTTP, preview skips approval, group afterCommit", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-rerun-test",
    scopes: ["content:read", "content:rerun", "sources:draft"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const suffix = Date.now();
  let httpHits = 0;
  const server = http.createServer((req, res) => {
    httpHits += 1;
    if (req.url?.endsWith(".xml")) {
      res.writeHead(200, { "content-type": "application/rss+xml" });
      res.end(`<rss version="2.0"><channel><title>T</title><item><guid>id-${suffix}</guid><title>Rerun Test</title><link>http://127.0.0.1/art</link><description>Hello</description></item></channel></rss>`);
      return;
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html><body><p>Hello</p></body></html>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const sourceId = `test-rerun-src-${suffix}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "Rerun Test Source",
    kind: "rss",
    config: { feedUrl: `${baseUrl}/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
  });
  const articleId = `rerun-art-${suffix}`;
  const articleUrl = `${baseUrl}/${articleId}`;
  await sql`
    INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
    VALUES (${articleId}, ${sourceId}, ${`id-${suffix}`}, ${articleUrl}, 'Rerun Test', now(), now())
  `;

  const prevAllowPrivate = config.allowPrivateNetworkFetch;
  config.allowPrivateNetworkFetch = true;
  try {
    // 1. Unapproved presentation call must fail BEFORE any outbound HTTP
    await assert.rejects(
      () => AdminService.rerunContent(agent, articleId, "presentation", `req-unapp-${suffix}`, { version: "a".repeat(64) }),
      ApprovalRequiredError,
    );
    assert.equal(httpHits, 0);

    // 2. preview: true is L1 and must NOT burn an approval
    const dryPres = await AdminService.rerunContent(agent, articleId, "presentation", `req-prev-${suffix}`, { version: "a".repeat(64) }, { dryRun: true }) as { approval?: { approvalId: string } };
    const presAprId = dryPres.approval!.approvalId;
    await AdminService.decideApproval(HUMAN, presAprId, "approved", "Approve presentation");

    const previewRes = await AdminService.rerunContent(agent, articleId, "presentation", `req-prev-${suffix}`, { preview: true }, { approvalId: presAprId });
    assert.ok(previewRes && "version" in previewRes);
    assert.ok(httpHits > 0);
    const [aprAfterPreview] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${presAprId}`;
    assert.equal(aprAfterPreview?.used_at, null);
  } finally {
    config.allowPrivateNetworkFetch = prevAllowPrivate;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // 3. group rerun: rollback on invalid requestId does not burn approval; valid commit succeeds
  const badGroupDry = await AdminService.rerunContent(agent, articleId, "group", "bad", {}, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, badGroupDry.approval!.approvalId, "approved", "Approve bad group");
  await assert.rejects(
    () => AdminService.rerunContent(agent, articleId, "group", "bad", {}, { approvalId: badGroupDry.approval!.approvalId }),
  );
  const [badGroupApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${badGroupDry.approval!.approvalId}`;
  assert.equal(badGroupApr?.used_at, null);

  const okReqId = `req-grp-ok-${suffix}`;
  const okGroupDry = await AdminService.rerunContent(agent, articleId, "group", okReqId, {}, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, okGroupDry.approval!.approvalId, "approved", "Approve ok group");
  const grpRes = await AdminService.rerunContent(agent, articleId, "group", okReqId, {}, { approvalId: okGroupDry.approval!.approvalId }) as { jobId: string | null };
  assert.ok(grpRes && "jobId" in grpRes);
});

test("L2 withTx + rollback coverage: detachFromFact, releaseReceipt, mergeStories, updateFeedback, setSeoIndexed, overrideFields", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-l2-six",
    scopes: ["content:write", "ops:recover", "feedback:write", "sources:draft"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const suffix = Date.now();
  const sourceId = `test-six-src-${suffix}`;
  await AdminService.createSource(agent, {
    id: sourceId,
    name: "Six L2 Test Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    tier: "T2",
    participation_mode: "editorial",
    interval_minutes: 60,
  });

  const articleId = `six-art-${suffix}`;
  await sql`
    INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
    VALUES (${articleId}, ${sourceId}, ${articleId}, ${`https://example.com/${articleId}`}, 'Six L2 Test', now(), now())
  `;
  await sql`
    INSERT INTO publications (article_id, title, source_id, channel, url, discovered_at, timeline_at, sort_at, eligible, selected, visible_after, visibility, score)
    VALUES (${articleId}, 'Six L2 Test', ${sourceId}, 'news', ${`https://example.com/${articleId}`}, now(), now(), now(), true, true, now(), 'public', 80)
  `;

  // 1. detachFromFact: rollback on missing article FK + commit on valid article
  const detBadDry = await AdminService.detachFromFact(agent, `missing-art-${suffix}`, "rollback detach", { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, detBadDry.approval!.approvalId, "approved", "Approve bad detach");
  await assert.rejects(
    () => AdminService.detachFromFact(agent, `missing-art-${suffix}`, "rollback detach", { approvalId: detBadDry.approval!.approvalId }),
  );
  const [detBadApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${detBadDry.approval!.approvalId}`;
  assert.equal(detBadApr?.used_at, null);

  const detOkDry = await AdminService.detachFromFact(agent, articleId, "valid detach", { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, detOkDry.approval!.approvalId, "approved", "Approve ok detach");
  const detRes = await AdminService.detachFromFact(agent, articleId, "valid detach", { approvalId: detOkDry.approval!.approvalId }) as { detached: number };
  assert.equal(detRes.detached, 0);

  // 2. releaseReceipt: rollback on non-unknown receipt + commit on unknown unbilled receipt
  const [recCompleted] = await sql<Array<{ id: number }>>`
    INSERT INTO receipts (logical_key, service, model, purpose, subject, status, usage, cost)
    VALUES (${`lk-c-${suffix}`}, 'openai', 'gpt-4o-mini', 'analyze', ${`art:${articleId}:s`}, 'completed', NULL, NULL)
    RETURNING id
  `;
  const recBadDry = await AdminService.releaseReceipt(agent, recCompleted!.id, "bad release", { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, recBadDry.approval!.approvalId, "approved", "Approve bad release");
  await assert.rejects(
    () => AdminService.releaseReceipt(agent, recCompleted!.id, "bad release", { approvalId: recBadDry.approval!.approvalId }),
    Conflict,
  );
  const [recBadApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${recBadDry.approval!.approvalId}`;
  assert.equal(recBadApr?.used_at, null);

  const [recUnknown] = await sql<Array<{ id: number }>>`
    INSERT INTO receipts (logical_key, service, model, purpose, subject, status, usage, cost)
    VALUES (${`lk-u-${suffix}`}, 'openai', 'gpt-4o-mini', 'analyze', ${`art:${articleId}:u`}, 'unknown', NULL, NULL)
    RETURNING id
  `;
  const recOkDry = await AdminService.releaseReceipt(agent, recUnknown!.id, "ok release", { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, recOkDry.approval!.approvalId, "approved", "Approve ok release");
  const recRes = await AdminService.releaseReceipt(agent, recUnknown!.id, "ok release", { approvalId: recOkDry.approval!.approvalId }) as { status: string };
  assert.equal(recRes.status, "failed");

  // 3. mergeStories: rollback on self-merge + commit on two distinct stories
  const [s1] = await sql<Array<{ id: number }>>`
    INSERT INTO stories (public_id, title, digest, first_report_at, latest_at) VALUES (gen_random_uuid(), 'Story 1', 'D1', now(), now()) RETURNING id
  `;
  const [s2] = await sql<Array<{ id: number }>>`
    INSERT INTO stories (public_id, title, digest, first_report_at, latest_at) VALUES (gen_random_uuid(), 'Story 2', 'D2', now(), now()) RETURNING id
  `;
  const mergeBadDry = await AdminService.mergeStories(agent, s1!.id, s1!.id, "self merge", { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, mergeBadDry.approval!.approvalId, "approved", "Approve self merge");
  await assert.rejects(
    () => AdminService.mergeStories(agent, s1!.id, s1!.id, "self merge", { approvalId: mergeBadDry.approval!.approvalId }),
  );
  const [mergeBadApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${mergeBadDry.approval!.approvalId}`;
  assert.equal(mergeBadApr?.used_at, null);

  const mergeOkDry = await AdminService.mergeStories(agent, s1!.id, s2!.id, "valid merge", { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, mergeOkDry.approval!.approvalId, "approved", "Approve ok merge");
  await AdminService.mergeStories(agent, s1!.id, s2!.id, "valid merge", { approvalId: mergeOkDry.approval!.approvalId });
  const [mergedRow] = await sql<Array<{ merged_into: number | null }>>`SELECT merged_into FROM stories WHERE id = ${s1!.id}`;
  assert.equal(mergedRow?.merged_into, s2!.id);

  // 4. updateFeedback: rollback on stale version + commit on matching version
  const [fb] = await sql<Array<{ id: number; updated_at: Date }>>`
    INSERT INTO feedback (content, source_hash, status) VALUES ('Test feedback', ${`sh-${suffix}`}, 'new') RETURNING id, updated_at
  `;
  const fbVersion = new Date(fb!.updated_at).toISOString();
  const fbBadDry = await AdminService.updateFeedback(agent, fb!.id, { status: "triaged", version: "1999-01-01T00:00:00.000Z" }, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, fbBadDry.approval!.approvalId, "approved", "Approve stale fb");
  await assert.rejects(
    () => AdminService.updateFeedback(agent, fb!.id, { status: "triaged", version: "1999-01-01T00:00:00.000Z" }, { approvalId: fbBadDry.approval!.approvalId }),
    Conflict,
  );
  const [fbBadApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${fbBadDry.approval!.approvalId}`;
  assert.equal(fbBadApr?.used_at, null);

  const fbOkDry = await AdminService.updateFeedback(agent, fb!.id, { status: "triaged", version: fbVersion }, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, fbOkDry.approval!.approvalId, "approved", "Approve ok fb");
  const fbUpdated = await AdminService.updateFeedback(agent, fb!.id, { status: "triaged", version: fbVersion }, { approvalId: fbOkDry.approval!.approvalId }) as { status: string };
  assert.equal(fbUpdated.status, "triaged");

  // 5. setSeoIndexed: rollback on empty reason + commit on valid reason
  const seoBadDry = await AdminService.setSeoIndexed(agent, articleId, { indexed: true, reason: "   " }, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, seoBadDry.approval!.approvalId, "approved", "Approve bad seo");
  await assert.rejects(
    () => AdminService.setSeoIndexed(agent, articleId, { indexed: true, reason: "   " }, { approvalId: seoBadDry.approval!.approvalId }),
  );
  const [seoBadApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${seoBadDry.approval!.approvalId}`;
  assert.equal(seoBadApr?.used_at, null);

  const seoOkDry = await AdminService.setSeoIndexed(agent, articleId, { indexed: true, reason: "index article" }, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, seoOkDry.approval!.approvalId, "approved", "Approve ok seo");
  await AdminService.setSeoIndexed(agent, articleId, { indexed: true, reason: "index article" }, { approvalId: seoOkDry.approval!.approvalId });
  const [pubSeo] = await sql<Array<{ seo_indexed_at: Date | null; seo_excluded_at: Date | null }>>`
    SELECT seo_indexed_at, seo_excluded_at FROM publications WHERE article_id = ${articleId}
  `;
  assert.ok(pubSeo?.seo_indexed_at instanceof Date);
  assert.equal(pubSeo?.seo_excluded_at, null);

  // 6. overrideFields: rollback on stale version + commit on version 0
  const ovBadDry = await AdminService.overrideFields(agent, articleId, { fields: { title: "Bad" }, reason: "stale", version: 99 }, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, ovBadDry.approval!.approvalId, "approved", "Approve stale ov");
  await assert.rejects(
    () => AdminService.overrideFields(agent, articleId, { fields: { title: "Bad" }, reason: "stale", version: 99 }, { approvalId: ovBadDry.approval!.approvalId }),
    Conflict,
  );
  const [ovBadApr] = await sql<Array<{ used_at: Date | null }>>`SELECT used_at FROM admin_approvals WHERE id = ${ovBadDry.approval!.approvalId}`;
  assert.equal(ovBadApr?.used_at, null);

  const ovOkDry = await AdminService.overrideFields(agent, articleId, { fields: { title: "Overridden Title" }, reason: "fix title", version: 0 }, { dryRun: true }) as { approval?: { approvalId: string } };
  await AdminService.decideApproval(HUMAN, ovOkDry.approval!.approvalId, "approved", "Approve ok ov");
  await AdminService.overrideFields(agent, articleId, { fields: { title: "Overridden Title" }, reason: "fix title", version: 0 }, { approvalId: ovOkDry.approval!.approvalId });
  const [ovRow] = await sql<Array<{ fields: { title?: string }; version: number }>>`SELECT fields, version FROM editorial_overrides WHERE article_id = ${articleId}`;
  assert.equal(ovRow?.fields?.title, "Overridden Title");
  assert.equal(ovRow?.version, 1);
});

test("Service token scope editing (L3 human-only) and approval evidence/weights/urls", async () => {
  // 1. Create token, update its scopes as human, verify immediate effect & L0 rejection for agent
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "scope-edit-bot",
    scopes: ["ops:read"],
  });
  const agent = await verifyServiceToken(issued.plaintextToken);
  assert.ok(agent);
  assert.deepEqual(agent.scopes, ["ops:read"]);

  // Agent cannot edit token scopes
  await assert.rejects(
    () => AdminService.updateTokenScopes(agent, issued.token.id, ["ops:read", "sources:read"], "Self-grant"),
    ForbiddenError,
  );

  // Empty scopes or L0/L3 scope escalation must fail with ValidationError
  await assert.rejects(
    () => AdminService.updateTokenScopes(HUMAN, issued.token.id, [], "Empty"),
    ValidationError,
  );
  await assert.rejects(
    () => AdminService.updateTokenScopes(HUMAN, issued.token.id, ["iam:manage"], "L0 escalation"),
    ValidationError,
  );

  // Human updates scopes -> immediately reflected on verifyServiceToken
  const updated = await AdminService.updateTokenScopes(HUMAN, issued.token.id, ["ops:read", "sources:read", "sources:draft", "sources:write"], "Add source draft & write");
  assert.deepEqual(updated?.scopes, ["ops:read", "sources:read", "sources:draft", "sources:write"]);
  const verifiedAfter = await verifyServiceToken(issued.plaintextToken);
  assert.deepEqual(verifiedAfter?.scopes, ["ops:read", "sources:read", "sources:draft", "sources:write"]);

  // Revoked token cannot have scopes edited
  await AdminService.revokeToken(HUMAN, issued.token.id, "Cleanup");
  await assert.rejects(
    () => AdminService.updateTokenScopes(HUMAN, issued.token.id, ["ops:read"], "After revoke"),
    Conflict,
  );

  // 2. Approval dry-run attaches resourceUrls, weights, and safetyChecks
  const dry = await AdminService.createSource(verifiedAfter!, {
    id: "ev-check-source",
    name: "Evidence Check Feed",
    kind: "rss",
    config: { feedUrl: "https://example.com/labour-feed.xml" },
    tier: "T1",
    participation_mode: "editorial",
    enabled: true,
    reason: "Check evidence attachment",
  }, { dryRun: true }) as { impactSummary?: { resourceUrls?: Array<{ url: string }>; evidence?: { weights?: { tier?: string; threshold?: number }; safetyChecks?: unknown[] } } };

  assert.ok(dry.impactSummary?.resourceUrls?.some((u) => u.url === "https://example.com/labour-feed.xml"));
  assert.equal(dry.impactSummary?.evidence?.weights?.tier, "T1");
  assert.equal(dry.impactSummary?.evidence?.weights?.threshold, 60);
  assert.ok(Array.isArray(dry.impactSummary?.evidence?.safetyChecks));

  // 3. deleteSource (L3 human-only): succeeds for empty source, rejects for agent or source with articles
  await AdminService.createSource(verifiedAfter!, {
    id: "del-empty-src",
    name: "Deletable Empty Source",
    kind: "rss",
    config: { feedUrl: "https://example.com/del.xml" },
    enabled: false,
    reason: "Test delete",
  });
  await assert.rejects(
    () => AdminService.deleteSource(verifiedAfter!, "del-empty-src", "Agent delete"),
    ForbiddenError,
  );
  const delRes = await AdminService.deleteSource(HUMAN, "del-empty-src", "Cleanup empty test source");
  assert.deepEqual(delRes, { deleted: true, id: "del-empty-src" });
  const afterDel = await AdminService.sourceDetail(HUMAN, "del-empty-src");
  assert.equal(afterDel, null);
});

test("L2 dry-run contract: all L2 actions attach non-empty resourceUrls and evidence", async () => {
  const issued = await AdminService.createToken(HUMAN, {
    actorLabel: "agent-l2-evidence-contract",
    scopes: ["ops:recover", "models:write", "content:write", "content:rerun", "feedback:write", "sources:draft"],
  });
  const agent = (await verifyServiceToken(issued.plaintextToken))!;
  const suffix = Date.now();
  const sourceId = `ev-l2-src-${suffix}`;
  const articleId = `ev-l2-art-${suffix}`;

  await AdminService.createSource(agent, {
    id: sourceId,
    name: "Evidence L2 Source",
    kind: "rss",
    config: { feedUrl: `https://example.com/${sourceId}.xml` },
    enabled: false,
    reason: "Fixture",
  });
  await sql`
    INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at, processing_state)
    VALUES (${articleId}, ${sourceId}, ${`id-${suffix}`}, ${`https://example.com/${articleId}`}, 'L2 Evidence Article', now(), now(), 'failed')
  `;
  await sql`
    INSERT INTO publications (article_id, title, source_id, channel, url, discovered_at, timeline_at, sort_at, eligible, selected, visible_after, visibility, score)
    VALUES (${articleId}, 'L2 Evidence Article', ${sourceId}, 'news', ${`https://example.com/${articleId}`}, now(), now(), now(), true, true, now(), 'public', 80)
  `;
  const [s1] = await sql<Array<{ id: number }>>`
    INSERT INTO stories (public_id, title, digest, first_report_at, latest_at) VALUES (gen_random_uuid(), 'Ev Story 1', 'D1', now(), now()) RETURNING id
  `;
  const [s2] = await sql<Array<{ id: number }>>`
    INSERT INTO stories (public_id, title, digest, first_report_at, latest_at) VALUES (gen_random_uuid(), 'Ev Story 2', 'D2', now(), now()) RETURNING id
  `;
  const [rec] = await sql<Array<{ id: number }>>`
    INSERT INTO receipts (logical_key, service, model, purpose, subject, status, usage, cost)
    VALUES (${`lk-ev-${suffix}`}, 'openai', 'gpt-4o-mini', 'analyze', ${`art:${articleId}:ev`}, 'unknown', NULL, NULL)
    RETURNING id
  `;
  const [fb] = await sql<Array<{ id: number; updated_at: Date }>>`
    INSERT INTO feedback (content, source_hash, status) VALUES ('Evidence feedback test', ${`sh-ev-${suffix}`}, 'new') RETURNING id, updated_at
  `;

  const modelChoices = Object.keys(modelSources);
  const firstModel = modelChoices[0] ?? "default";

  const results: Array<{ name: string; res: unknown }> = [
    { name: "ops.requeue_failed", res: await AdminService.requeueFailed(agent, { group: null, reason: "Requeue failed batch" }, { dryRun: true }) },
    { name: "ops.release_receipt", res: await AdminService.releaseReceipt(agent, rec!.id, "Release stuck receipt", { dryRun: true }) },
    { name: "models.switch", res: await AdminService.switchModel(agent, "prefilter", firstModel, "Switch prefilter", { dryRun: true }) },
    { name: "content.moderate(visibility)", res: await AdminService.setVisibility(agent, articleId, { visibility: "withdrawn", reason: "Hide article", version: 0 }, { dryRun: true }) },
    { name: "content.moderate(seo)", res: await AdminService.setSeoIndexed(agent, articleId, { indexed: false, reason: "Noindex article" }, { dryRun: true }) },
    { name: "content.moderate(override)", res: await AdminService.overrideFields(agent, articleId, { fields: { title: "New" }, reason: "Fix title", version: 0 }, { dryRun: true }) },
    { name: "content.moderate(detach)", res: await AdminService.detachFromFact(agent, articleId, "Detach fact", { dryRun: true }) },
    { name: "content.moderate(merge)", res: await AdminService.mergeStories(agent, s1!.id, s2!.id, "Merge story", { dryRun: true }) },
    { name: "content.rerun", res: await AdminService.rerunContent(agent, articleId, "group", `req-ev-${suffix}`, {}, { dryRun: true }) },
    { name: "feedback.update", res: await AdminService.updateFeedback(agent, fb!.id, { status: "triaged", note: "Triage", version: new Date(fb!.updated_at).toISOString() }, { dryRun: true }) },
  ];

  for (const item of results) {
    const r = item.res as {
      diff?: Array<{ before: unknown; after: unknown }>;
      impactSummary?: {
        resourceUrls?: Array<{ label: string; url: string }>;
        evidence?: { previewCount?: number; safetyChecks?: Array<{ label: string; ok: boolean; detail: string }> };
      };
    };
    assert.ok(r.impactSummary?.resourceUrls && r.impactSummary.resourceUrls.length > 0, `${item.name} must include resourceUrls`);
    assert.ok(r.impactSummary?.evidence && Object.keys(r.impactSummary.evidence).length > 0, `${item.name} must include evidence`);
    if (item.name === "ops.requeue_failed") {
      assert.ok((r.impactSummary.evidence.previewCount ?? 0) >= 1, "requeueFailed must count failed articles");
    }
    if (item.name === "content.rerun") {
      assert.equal(r.diff?.[0]?.before, "failed", "rerunContent diff.before must reflect real processing_state");
    }
    if (item.name === "content.moderate(visibility)") {
      assert.equal(r.diff?.[0]?.before, "public", "setVisibility diff.before must reflect real visibility");
    }
    if (item.name === "content.moderate(detach)") {
      assert.ok(r.impactSummary.evidence.safetyChecks?.[0]?.detail.includes("L2 Evidence Article"), "detachFromFact must include real article title");
    }
  }
});

test("Stage 2C: Dynamic Config Registry L1 draft/validate, L2 approval-gated publish & rollback, and static fallback", async () => {
  const agent: Principal = {
    actor: "agent:config-bot",
    actorType: "agent",
    role: "agent",
    scopes: ["config:read", "config:draft", "config:write"],
    tenantScope: null,
  };

  invalidateConfigCache();
  const initial = await loadActiveConfig("default");
  assert.equal(initial.source, "static");

  const payload1 = getStaticConfigPayload();
  payload1.selection.thresholds.T1 = 62;
  const v1 = await AdminService.createConfigDraft(agent, { payload: payload1, reason: "Create v1 draft" });
  assert.equal(v1.status, "draft");

  const validated1 = await AdminService.validateConfigVersion(agent, v1.id);
  assert.deepEqual(validated1.validation_report?.errors, []);
  assert.equal(validated1.status, "validated");
  assert.equal(validated1.validation_report?.valid, true);

  await assert.rejects(
    () => AdminService.publishConfigVersion(agent, v1.id, { dryRun: false }),
    ApprovalRequiredError,
  );

  const dryRun = await AdminService.publishConfigVersion(agent, v1.id, { dryRun: true, reason: "Publish v1" }) as {
    dryRun: boolean;
    approval?: { approvalId: string };
  };
  assert.equal(dryRun.dryRun, true);
  assert.ok(dryRun.approval?.approvalId);

  await AdminService.decideApproval(HUMAN, dryRun.approval!.approvalId, "approved", "Approved v1");
  const published1 = await AdminService.publishConfigVersion(agent, v1.id, {
    dryRun: false,
    approvalId: dryRun.approval!.approvalId,
    idempotencyKey: `pub-v1-${v1.id}`,
    reason: "Publish v1",
  }) as { status: string; version_num: number };
  assert.equal(published1.status, "published");

  invalidateConfigCache();
  const active1 = await loadActiveConfig("default");
  assert.equal(active1.source, "db");
  assert.equal(active1.versionId, v1.id);
  assert.equal(active1.payload.selection.thresholds.T1, 62);

  // Create & publish v2 as human, then rollback to v1
  const payload2 = getStaticConfigPayload();
  payload2.selection.thresholds.T1 = 64;
  const v2 = await AdminService.createConfigDraft(HUMAN, { payload: payload2, reason: "Create v2" });
  await AdminService.validateConfigVersion(HUMAN, v2.id);
  await AdminService.publishConfigVersion(HUMAN, v2.id, { reason: "Human publish v2" });

  invalidateConfigCache();
  const active2 = await loadActiveConfig("default");
  assert.equal(active2.versionId, v2.id);
  assert.equal(active2.payload.selection.thresholds.T1, 64);

  await AdminService.rollbackConfigVersion(HUMAN, v1.id, { reason: "Rollback to v1" });
  invalidateConfigCache();
  const rolled = await loadActiveConfig("default");
  assert.equal(rolled.versionId, v1.id);
  assert.equal(rolled.payload.selection.thresholds.T1, 62);
});

test("Site UI locales & custom hex appearance: public/admin split, en mandatory, custom #RRGGBB validation", async () => {
  const split = await AdminService.updateUiLocales(HUMAN, { public: ["ru"], admin: ["zh"] }, "Split public and admin locales");
  assert.deepEqual(split.public, ["en", "ru"]);
  assert.deepEqual(split.admin, ["en", "zh"]);

  const onlyEn = await AdminService.updateUiLocales(HUMAN, { public: [], admin: [] }, "Disable ru and zh everywhere");
  assert.deepEqual(onlyEn.public, ["en"]);
  assert.deepEqual(onlyEn.admin, ["en"]);

  await assert.rejects(
    () => AdminService.updateSiteAppearance(HUMAN, {
      mode: "custom",
      light: { bg: "not-a-hex", surface: "#ffffff", sidebar: "#fdfdfb", accent: "#176b75" },
    }, "Invalid hex"),
    ValidationError,
  );

  const custom = await AdminService.updateSiteAppearance(HUMAN, {
    mode: "custom",
    light: { bg: "#F8F7F4", surface: "#FFFFFF", sidebar: "#F0EEE8", accent: "#A65011" },
  }, "Apply Artanovskaya custom colors");
  assert.equal(custom.mode, "custom");
  assert.equal(custom.light.bg, "#f8f7f4");
  assert.equal(custom.light.accent, "#a65011");

  const meta = await siteMeta();
  assert.deepEqual(meta.enabledUiLocales, ["en"]);
  assert.deepEqual(meta.adminUiLocales, ["en"]);
  assert.equal(meta.appearance?.mode, "custom");
  assert.equal(meta.appearance?.light.bg, "#f8f7f4");

  // Restore defaults
  await AdminService.updateUiLocales(HUMAN, { public: ["en", "ru", "zh"], admin: ["en", "ru", "zh"] }, "Restore all locales");
  await AdminService.updateSiteAppearance(HUMAN, { mode: "default" }, "Restore default appearance");
});
