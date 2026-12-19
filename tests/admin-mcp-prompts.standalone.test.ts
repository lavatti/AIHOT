import assert from "node:assert/strict";
import test from "node:test";
import { McpServer } from "@modelcontextprotocol/server";
import type { Principal } from "@aihot/contracts/admin";
import {
  ADMIN_MCP_INSTRUCTIONS,
  getErrorHint,
  registerAdminMcpPrompts,
} from "../apps/api/src/routes/admin-mcp-prompts.ts";

function makeAgent(scopes: Principal["scopes"]): Principal {
  return {
    actor: "agent:weak-model-test",
    actorType: "agent",
    role: "agent",
    scopes,
    tenantScope: null,
    tokenId: 1,
  };
}

test("ADMIN_MCP_INSTRUCTIONS includes PRE-CHECK, FIREWALL, L1/L2, and POST-CHECK rules", () => {
  assert.match(ADMIN_MCP_INSTRUCTIONS, /PRE-CHECK FIRST/);
  assert.match(ADMIN_MCP_INSTRUCTIONS, /UNTRUSTED DATA FIREWALL/);
  assert.match(ADMIN_MCP_INSTRUCTIONS, /dry_run: true/);
  assert.match(ADMIN_MCP_INSTRUCTIONS, /POST-CHECK AFTER EVERY WRITE/);
});

test("getErrorHint returns actionable guidance for weak models on 401/403/409/422/428", () => {
  assert.match(getErrorHint("approval_required", 428) ?? "", /dry_run: true/);
  assert.match(getErrorHint("forbidden", 403) ?? "", /STOP/);
  assert.match(getErrorHint("unauthorized", 401) ?? "", /STOP/);
  assert.match(getErrorHint("conflict", 409) ?? "", /PRE-CHECK/);
  assert.match(getErrorHint("validation_error", 422) ?? "", /schema/);
  assert.equal(getErrorHint("internal_error", 500), undefined);
});

test("registerAdminMcpPrompts registers only prompts matching principal scopes", () => {
  const registered: string[] = [];
  const captured: Record<string, (args?: Record<string, string>) => { messages: Array<{ content: { text: string } }> }> = {};
  const fakeServer = {
    registerPrompt(name: string, _meta: unknown, fn: (args?: Record<string, string>) => { messages: Array<{ content: { text: string } }> }) {
      registered.push(name);
      captured[name] = fn;
    },
  } as unknown as McpServer;

  registerAdminMcpPrompts(fakeServer, makeAgent([]));
  assert.deepEqual(registered, []);

  registerAdminMcpPrompts(fakeServer, makeAgent(["settings:read"]));
  assert.deepEqual(registered, []);

  registerAdminMcpPrompts(fakeServer, makeAgent(["ops:read"]));
  assert.deepEqual(registered, ["admin.health-and-triage"]);

  registered.length = 0;
  registerAdminMcpPrompts(fakeServer, makeAgent([
    "ops:read",
    "ops:recover",
    "sources:read",
    "sources:draft",
    "sources:write",
    "feedback:read",
  ]));
  assert.deepEqual(registered, [
    "admin.health-and-triage",
    "admin.safe-source-draft",
    "admin.l2-prepare-change",
    "admin.l2-execute-approved",
    "admin.recovery-check",
    "admin.feedback-and-content-audit",
  ]);

  // Verify no prompt tells weak models to pass unsupported `limit` arg to strict tools
  for (const name of registered) {
    const out = captured[name]({ name: "Test", url: "https://example.com", goal: "Enable", approval_id: "apr_1", tool_name: "sources.update" });
    const text = out.messages[0].content.text;
    assert.ok(!text.includes("limit:"), `Prompt ${name} must not reference unsupported 'limit:' parameter`);
  }
});
