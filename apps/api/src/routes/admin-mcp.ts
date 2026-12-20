// Authenticated Admin & IMS MCP: POST /api/admin/mcp (Streamable HTTP, Bearer service_tokens, strictly isolated from /api/mcp).
import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { AdminScope, Principal } from "@aihot/contracts/admin";
import { hasScope } from "@aihot/backend/admin/principal";
import { AdminService } from "@aihot/backend/admin/service";
import { verifyServiceToken } from "@aihot/backend/admin/tokens";
import { redactSecrets } from "@aihot/backend/audit";
import { config } from "@aihot/backend/config";
import { clientIp, sendProblem } from "../http/respond.ts";
import { ADMIN_MCP_INSTRUCTIONS, getErrorHint, registerAdminMcpPrompts } from "./admin-mcp-prompts.ts";

const MAX_REQUEST_BODY_SIZE = 256 * 1024;
const RATE_LIMIT_PER_MIN = 120;

interface McpRequestContext {
  principal: Principal;
  requestId: string;
}

const mcpCtx = new AsyncLocalStorage<McpRequestContext>();
const tokenBuckets = new Map<string, number[]>();

function isRateLimited(tokenKey: string): boolean {
  const now = Date.now();
  if (tokenBuckets.size > 5000) tokenBuckets.clear();
  const recent = (tokenBuckets.get(tokenKey) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  tokenBuckets.set(tokenKey, recent);
  return recent.length > RATE_LIMIT_PER_MIN;
}

function parseIpv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

function ipAllowed(ip: string): boolean {
  const list = config.adminMcpAllowedCidrs;
  if (!list.length) return true;
  const normalized = ip.replace(/^::ffff:/, "");
  const ip4 = parseIpv4(normalized);
  return list.some((raw) => {
    const entry = raw.trim();
    if (!entry) return false;
    if (entry === normalized || entry === ip) return true;
    const slash = entry.indexOf("/");
    if (slash === -1) return false;
    const net = entry.slice(0, slash);
    const prefix = Number(entry.slice(slash + 1));
    if (!Number.isInteger(prefix)) return false;
    if (net === "::1" && prefix === 128) return normalized === "::1";
    const net4 = parseIpv4(net);
    if (ip4 !== null && net4 !== null && prefix >= 0 && prefix <= 32) {
      const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
      return (ip4 & mask) === (net4 & mask);
    }
    return false;
  });
}

function toolOk(data: unknown) {
  const safe = redactSecrets(data);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(safe, null, 2) }],
    structuredContent: typeof safe === "object" && safe !== null && !Array.isArray(safe)
      ? (safe as Record<string, unknown>)
      : { result: safe },
  };
}

function toolFail(error: unknown) {
  const err = error as { code?: string; message?: string; statusCode?: number; approvalId?: string };
  const status = err.statusCode ?? 400;
  const hint = getErrorHint(err.code, status, err.message);
  const payload = {
    error: err.code ?? "error",
    status,
    message: err.message ?? String(error),
    ...(err.approvalId ? { approvalId: err.approvalId } : {}),
    ...(hint ? { hint } : {}),
  };
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function registerIfScoped<S extends z.ZodRawShape>(
  server: McpServer,
  principal: Principal,
  scope: AdminScope,
  name: string,
  meta: { description: string; inputSchema: z.ZodObject<S>; readOnly?: boolean },
  fn: (args: z.infer<z.ZodObject<S>>, ctx: McpRequestContext) => Promise<unknown>,
) {
  if (!hasScope(principal, scope)) return;
  server.registerTool(
    name,
    {
      description: meta.description,
      inputSchema: meta.inputSchema,
      annotations: {
        readOnlyHint: meta.readOnly ?? false,
        destructiveHint: false,
        idempotentHint: meta.readOnly ?? false,
        openWorldHint: false,
      },
    },
    async (args: z.infer<z.ZodObject<S>>) => {
      const ctx = mcpCtx.getStore()!;
      try {
        return toolOk(await fn(args, ctx));
      } catch (error) {
        return toolFail(error);
      }
    },
  );
}

function buildAdminMcpServer(): McpServer {
  const ctx = mcpCtx.getStore()!;
  const p = ctx.principal;
  const server = new McpServer(
    { name: "aihot-admin-mcp", version: "1.0.0" },
    {
      instructions: ADMIN_MCP_INSTRUCTIONS,
    },
  );
  registerAdminMcpPrompts(server, p);

  // ---- L1 Read & Diagnostics ----
  registerIfScoped(server, p, "ops:read", "ops.overview", {
    description: "[L1 Read] System health overview, failing sources, stuck receipts, pending approvals, active tokens, recent audit.",
    inputSchema: z.strictObject({}),
    readOnly: true,
  }, async (_args, c) => AdminService.systemOverview(c.principal));

  registerIfScoped(server, p, "ops:read", "ops.runs_list", {
    description: "[L1 Read] Background job runs, stuck receipts, and unknown deliveries.",
    inputSchema: z.strictObject({}),
    readOnly: true,
  }, async (_args, c) => AdminService.runsOverview(c.principal));

  registerIfScoped(server, p, "sources:read", "sources.list", {
    description: "[L1 Read] List configured data sources with health and pagination.",
    inputSchema: z.strictObject({
      q: z.string().optional(),
      kind: z.string().optional(),
      health: z.string().optional(),
      enabled: z.enum(["true", "false"]).optional(),
      page: z.number().int().min(1).max(1000).default(1),
    }),
    readOnly: true,
  }, async (args, c) => AdminService.listSources(c.principal, args));

  registerIfScoped(server, p, "sources:read", "sources.get", {
    description: "[L1 Read] Detailed configuration and recent fetch runs of one source.",
    inputSchema: z.strictObject({ id: z.string().min(1) }),
    readOnly: true,
  }, async (args, c) => AdminService.sourceDetail(c.principal, args.id));

  registerIfScoped(server, p, "sources:read", "sources.preview", {
    description: "[L1 Read] Dry-run parse preview of a draft or stored source.",
    inputSchema: z.strictObject({
      id: z.string().min(1),
      kind: z.enum(["rss", "web_list", "json_list", "x_search", "mp_account"]).optional(),
      config: z.record(z.string(), z.unknown()).optional(),
    }),
    readOnly: true,
  }, async (args, c) => args.kind && args.config
    ? AdminService.previewSource(c.principal, { id: args.id, kind: args.kind, config: args.config })
    : AdminService.previewStoredSource(c.principal, args.id));

  registerIfScoped(server, p, "models:read", "models.overview", {
    description: "[L1 Read] Pipeline model assignments, usage, and fallback configuration.",
    inputSchema: z.strictObject({ days: z.number().int().min(1).max(90).default(7) }),
    readOnly: true,
  }, async (args, c) => AdminService.modelsOverview(c.principal, args.days));

  registerIfScoped(server, p, "content:read", "content.search", {
    description: "[L1 Read] Search articles and publications.",
    inputSchema: z.strictObject({ q: z.string().default("") }),
    readOnly: true,
  }, async (args, c) => ({ rows: await AdminService.searchContent(c.principal, args.q) }));

  registerIfScoped(server, p, "content:read", "content.get_chain", {
    description: "[L1 Read] Full processing chain of an article.",
    inputSchema: z.strictObject({ id: z.string().min(1) }),
    readOnly: true,
  }, async (args, c) => AdminService.contentChain(c.principal, args.id));

  registerIfScoped(server, p, "feedback:read", "feedback.list", {
    description: "[L1 Read] List user feedback submissions.",
    inputSchema: z.strictObject({ status: z.string().optional(), page: z.number().int().min(1).default(1) }),
    readOnly: true,
  }, async (args, c) => AdminService.listFeedback(c.principal, args));

  registerIfScoped(server, p, "settings:read", "settings.overview", {
    description: "[L1 Read] Notification targets and service budgets (secrets redacted).",
    inputSchema: z.strictObject({}),
    readOnly: true,
  }, async (_args, c) => AdminService.settingsOverview(c.principal));

  registerIfScoped(server, p, "config:read", "config.get", {
    description: "[L1 Read] Active site, category, topic, selection threshold snapshot, or a specific config version by versionId.",
    inputSchema: z.strictObject({ versionId: z.string().uuid().optional() }),
    readOnly: true,
  }, async (args, c) => args.versionId
    ? AdminService.getConfigVersion(c.principal, args.versionId)
    : AdminService.configRegistry(c.principal));

  registerIfScoped(server, p, "config:read", "config.list", {
    description: "[L1 Read] List config sets and version history.",
    inputSchema: z.strictObject({ configKey: z.string().default("default") }),
    readOnly: true,
  }, async (args, c) => AdminService.listConfigSets(c.principal, args.configKey));

  registerIfScoped(server, p, "audit:read", "audit.list", {
    description: "[L1 Read] Query audit_log entries.",
    inputSchema: z.strictObject({
      subject: z.string().optional(),
      action: z.string().optional(),
      actorType: z.enum(["human", "agent", "system"]).optional(),
      result: z.enum(["success", "rejected", "conflict", "failed"]).optional(),
      page: z.number().int().min(1).default(1),
    }),
    readOnly: true,
  }, async (args, c) => AdminService.listAudit(c.principal, args));

  registerIfScoped(server, p, "approvals:read", "approvals.list", {
    description: "[L1 Read] List L2 approval requests and their status.",
    inputSchema: z.strictObject({ status: z.enum(["pending_human", "approved", "rejected", "expired"]).optional() }),
    readOnly: true,
  }, async (args, c) => ({ rows: await AdminService.listApprovals(c.principal, args.status) }));

  // ---- L1 Draft / L2 Approval-Gated Write Tools ----
  registerIfScoped(server, p, "sources:draft", "sources.create", {
    description: "[L1 Draft when enabled=false; L2 when enabled=true] Create a new source. Use lowercase slug id (^[a-z0-9][a-z0-9-]{2,79}$). For rss use config: { feedUrl }.",
    inputSchema: z.strictObject({
      id: z.string().min(1).describe("Lowercase kebab-case slug matching ^[a-z0-9][a-z0-9-]{2,79}$"),
      name: z.string().min(1),
      kind: z.enum(["rss", "web_list", "json_list"]),
      config: z.record(z.string(), z.unknown()).describe("For kind='rss' use { feedUrl: 'https://...' } (NOT url). For web_list/json_list use { url: 'https://...' }."),
      tier: z.enum(["T1", "T1_5", "T2", "EXCLUDE_MP"]).default("T2"),
      participation_mode: z.enum(["editorial", "hot_signal", "isolated"]).default("editorial"),
      interval_minutes: z.number().int().min(5).max(1440).default(60),
      enabled: z.boolean().default(false).describe("Keep false for L1 safe drafts."),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.createSource(c.principal, args, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "sources:write", "sources.update", {
    description: "[L2] Update source configuration or enabled state. Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      id: z.string().min(1),
      patch: z.record(z.string(), z.unknown()),
      version: z.string().min(1).describe("Exact updated_at ISO timestamp from sources.get (NOT '1')."),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.updateSource(c.principal, args.id, {
    patch: args.patch,
    version: args.version,
    reason: args.reason,
  }, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "sources:run", "sources.fetch_now", {
    description: "[L2] Trigger an immediate source fetch (60s cooldown). Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      id: z.string().min(1),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.fetchNow(c.principal, args.id, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "models:write", "models.switch", {
    description: "[L2] Switch active LLM model for a pipeline capability. Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      capability: z.string().min(1),
      model: z.string().nullable(),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.switchModel(c.principal, args.capability, args.model, args.reason, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "ops:recover", "ops.requeue_failed", {
    description: "[L2 <= 10 articles] Requeue failed articles for processing. Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      group: z.string().nullable().default(null),
      maxItems: z.number().int().min(1).max(10).default(10),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.requeueFailed(c.principal, args, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "ops:recover", "ops.release_receipt", {
    description: "[L2 when billed=false] Release a stuck unbilled receipt. Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      id: z.number().int().min(1),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.releaseReceipt(c.principal, args.id, args.reason, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "content:write", "content.moderate", {
    description: "[L2] Moderate one article/story (visibility or seo). Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      kind: z.enum(["visibility", "seo"]),
      id: z.string().min(1),
      visibility: z.enum(["public", "summary-only", "withdrawn"]).optional(),
      indexed: z.boolean().optional(),
      version: z.number().int().optional(),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => {
    const meta = {
      dryRun: args.dry_run,
      approvalId: args.approval_id,
      idempotencyKey: args.idempotency_key,
      requestId: c.requestId,
      reason: args.reason,
    };
    if (args.kind === "visibility") {
      return AdminService.setVisibility(c.principal, args.id, {
        visibility: args.visibility ?? "summary-only",
        reason: args.reason,
        version: args.version ?? 1,
      }, meta);
    }
    return AdminService.setSeoIndexed(c.principal, args.id, {
      indexed: args.indexed ?? false,
      reason: args.reason,
    }, meta);
  });

  registerIfScoped(server, p, "content:rerun", "content.rerun", {
    description: "[L2] Rerun one processing step for a single article. Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      id: z.string().min(1),
      step: z.enum(["extract", "analyze", "group", "presentation"]),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.rerunContent(c.principal, args.id, args.step, c.requestId, {}, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "feedback:write", "feedback.update", {
    description: "[L2] Update feedback status/note. Requires dry_run -> human approval -> retry with approval_id.",
    inputSchema: z.strictObject({
      id: z.number().int().min(1),
      status: z.string().optional(),
      note: z.string().nullable().optional(),
      version: z.string().min(1).describe("Exact updated_at ISO timestamp from sources.get (NOT '1')."),
      reason: z.string().min(3),
      dry_run: z.boolean().optional(),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.updateFeedback(c.principal, args.id, {
    status: args.status,
    note: args.note,
    version: args.version,
  }, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "config:draft", "config.create_draft", {
    description: "[L1 Draft] Create a new draft config_version (cloned from active config unless payload is supplied).",
    inputSchema: z.strictObject({
      configKey: z.string().default("default"),
      payload: z.record(z.string(), z.unknown()).optional(),
      reason: z.string().optional(),
    }),
  }, async (args, c) => AdminService.createConfigDraft(c.principal, {
    configKey: args.configKey,
    payload: args.payload as never,
    reason: args.reason,
  }, { requestId: c.requestId, reason: args.reason }));

  registerIfScoped(server, p, "config:draft", "config.validate", {
    description: "[L1 Draft] Validate a draft config_version and transition it to 'validated' if valid.",
    inputSchema: z.strictObject({
      versionId: z.string().uuid(),
      reason: z.string().optional(),
    }),
  }, async (args, c) => AdminService.validateConfigVersion(c.principal, args.versionId, {
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "config:write", "config.publish", {
    description: "[L2 Approval Required] Publish a validated config_version as active. Call with dry_run=true first, wait for human approval, then retry with approval_id.",
    inputSchema: z.strictObject({
      versionId: z.string().uuid(),
      reason: z.string().optional(),
      dry_run: z.boolean().default(false),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.publishConfigVersion(c.principal, args.versionId, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  registerIfScoped(server, p, "content:read", "research_reports.list", {
    description: "List draft, published, and archived research reports.",
    inputSchema: z.strictObject({}),
  }, async (_args, c) => AdminService.researchReportsOverview(c.principal));

  registerIfScoped(server, p, "content:write", "research_reports.publish", {
    description: "[L2 Approval Required] Publish a draft research report to /reports/:slug. Call with dry_run=true first, wait for human approval, then retry with approval_id.",
    inputSchema: z.strictObject({
      id: z.number().int().positive(),
      reason: z.string().min(3),
      dry_run: z.boolean().default(false),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.publishResearchReport(c.principal, args.id, args.reason, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
  }));

  registerIfScoped(server, p, "config:write", "config.rollback", {
    description: "[L2 Approval Required] Roll back active config to an earlier published config_version. Call with dry_run=true first, wait for human approval, then retry with approval_id.",
    inputSchema: z.strictObject({
      versionId: z.string().uuid(),
      reason: z.string().optional(),
      dry_run: z.boolean().default(false),
      approval_id: z.string().optional(),
      idempotency_key: z.string().optional(),
    }),
  }, async (args, c) => AdminService.rollbackConfigVersion(c.principal, args.versionId, {
    dryRun: args.dry_run,
    approvalId: args.approval_id,
    idempotencyKey: args.idempotency_key,
    requestId: c.requestId,
    reason: args.reason,
  }));

  return server;
}

export function registerAdminMcp(app: FastifyInstance) {
  const handler = createMcpHandler(buildAdminMcpServer, {
    legacy: "stateless",
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
  });

  app.route({
    method: ["GET", "POST", "DELETE"],
    url: "/api/admin/mcp",
    bodyLimit: MAX_REQUEST_BODY_SIZE,
    handler: async (req: FastifyRequest, reply: FastifyReply) => {
      reply.header("Cache-Control", "no-store");
      if (!ipAllowed(clientIp(req))) {
        return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "Client IP not allowed for Admin MCP." });
      }
      const auth = req.headers.authorization;
      const bearer = auth && /^Bearer\s+(.+)$/i.exec(auth)?.[1];
      const principal = await verifyServiceToken(bearer, req.id);
      if (!principal) {
        return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "Valid Bearer service token required." });
      }
      if (isRateLimited(`tok:${principal.tokenId ?? principal.actor}`)) {
        return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "Admin MCP rate limit exceeded." });
      }
      if (req.method === "POST" && Array.isArray(req.body)) {
        return reply.code(400).type("application/json").send({ jsonrpc: "2.0", error: { code: -32600, message: "Batch requests are not supported" }, id: null });
      }

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === undefined || k === "content-length" || k === "host") continue;
        headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
      }
      const body = req.method === "POST" && typeof req.body === "string" ? req.body : undefined;
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      const request = new Request(`${config.siteUrl}${req.raw.url ?? "/api/admin/mcp"}`, {
        method: req.method,
        headers,
        body,
        signal: gone.signal,
      });
      const parsed = req.method === "POST" && body === undefined ? { parsedBody: req.body ?? null } : undefined;
      const res = await mcpCtx.run({ principal, requestId: req.id }, () => handler.fetch(request, parsed));
      reply.code(res.status);
      res.headers.forEach((v, k) => {
        if (k.toLowerCase() !== "content-length") reply.header(k, v);
      });
      return reply.send(Buffer.from(await res.arrayBuffer()));
    },
  });
}
