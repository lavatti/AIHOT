// Shared AdminService facade used by Admin UI, REST /api/admin/*, and Admin MCP (/api/admin/mcp).
import type {
  AdminConfigSnapshot,
  AdminSystemOverview,
  ApprovalDiffEntry,
  BeforeJson,
  DryRunResult,
  Principal,
} from "@aihot/contracts/admin";
import { ENGLISH } from "@aihot/contracts/english";
import { resolveCommitSha } from "@aihot/contracts/release";
import { categoryLabel } from "@aihot/contracts/taxonomy";
import { CATEGORIES } from "@aihot/industry/taxonomy";
import { SELECTION } from "@aihot/industry/selection";
import { TOPICS } from "../publication/topics.ts";
import { SITE } from "@aihot/site";
import { audit, auditRejected, listAudit, type AuditListFilter } from "../audit.ts";
import { config } from "../config.ts";
import { sql } from "../db.ts";
import { detachFromFact, mergeStories } from "../events/corrections.ts";
import { resolveDelivery } from "../notify/deliver.ts";
import { releaseReceipt } from "../operations/recover.ts";
import { awaitingRelease } from "../providers/receipts.ts";
import { computeParamsHash, consumeApproval, createApprovalRequest, decideApproval, listApprovals, withIdempotency } from "./approvals.ts";
import { contentChain, overrideFields, rerun, searchContent, setSeoIndexed, setVisibility } from "./content.ts";
import { eraseFeedback, listFeedback, updateFeedback } from "./feedback.ts";
import { modelsOverview, switchModel } from "./models.ts";
import { assertHuman, assertScope, ForbiddenError, ValidationError } from "./principal.ts";
import { requeueFailedArticles, runsOverview } from "./runs.ts";
import { setTargetEnabled, settingsOverview, updateBudget } from "./settings.ts";
import { createSource, fetchNow, listSources, previewSource, previewStoredSource, sourceDetail, updateSource, type SourceListFilters } from "./sources.ts";
import { createServiceToken, listServiceTokens, revokeServiceToken, type CreateTokenInput } from "./tokens.ts";

export interface ExecMeta {
  dryRun?: boolean;
  approvalId?: string;
  idempotencyKey?: string;
  requestId?: string;
  reason?: string;
}

const FETCH_COOLDOWN_MS = 60_000;
const recentFetches = new Map<string, number>();

async function runL2<T>(
  principal: Principal,
  meta: ExecMeta,
  spec: {
    action: string;
    subject: string;
    targetIds: string[];
    payload: unknown;
    buildDiff: () => Promise<{ diff: ApprovalDiffEntry[]; warnings?: string[]; riskLevel?: string }>;
    execute: () => Promise<T>;
  },
): Promise<BeforeJson<DryRunResult> | T> {
  if (meta.dryRun) {
    const { diff, warnings = [], riskLevel = "l2_approval_required" } = await spec.buildDiff();
    const impactSummary = { affectedCount: Math.max(spec.targetIds.length, 1), riskLevel, warnings };
    if (principal.actorType === "agent") {
      const { approvalId, expiresAt } = await createApprovalRequest(principal, {
        action: spec.action,
        subject: spec.subject,
        targetIds: spec.targetIds,
        payload: spec.payload,
        diff,
        impactSummary,
        reason: meta.reason ?? null,
      });
      await audit(principal.actor, `${spec.action}.prepare`, spec.subject, meta.reason ?? "Dry-run L2 prepare", null, { approvalId, diff }, {
        actorType: principal.actorType,
        approvalRef: approvalId,
        requestId: meta.requestId,
      });
      return {
        dryRun: true,
        action: spec.action,
        subject: spec.subject,
        valid: true,
        diff,
        impactSummary,
        approval: {
          required: true,
          mode: "human_approval_required",
          approvalId,
          status: "pending_human",
          expiresAt: expiresAt.toISOString(),
          humanApprovalRequired: true,
        },
      };
    }
    return { dryRun: true, action: spec.action, subject: spec.subject, valid: true, diff, impactSummary };
  }

  const paramsHash = computeParamsHash(spec.action, spec.subject, spec.targetIds, spec.payload);
  return withIdempotency(principal.actor, spec.action, meta.idempotencyKey, paramsHash, async (tx) => {
    if (principal.actorType === "agent") {
      await consumeApproval(meta.approvalId, principal, {
        action: spec.action,
        subject: spec.subject,
        targetIds: spec.targetIds,
        payload: spec.payload,
      }, tx, meta.requestId);
    }
    const res = await spec.execute();
    if (principal.actorType === "agent" && meta.approvalId) {
      await audit(principal.actor, `${spec.action}.confirmed`, spec.subject, meta.reason ?? "Executed approved L2 request", null, { approvalId: meta.approvalId }, {
        db: tx,
        actorType: principal.actorType,
        approvalRef: meta.approvalId,
        requestId: meta.requestId,
      });
    }
    return res;
  });
}

export const AdminService = {
  // ---- Overview & Read-Only Config (L1) ----
  async systemOverview(principal: Principal): Promise<BeforeJson<AdminSystemOverview>> {
    assertScope(principal, "ops:read");
    const [dbCheck] = await sql<Array<{ ok: number }>>`SELECT 1 AS ok`;
    const [src] = await sql<Array<{ total: number; enabled: number; failing: number; degraded: number }>>`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE enabled)::int AS enabled,
             count(*) FILTER (WHERE enabled AND health = 'failing')::int AS failing,
             count(*) FILTER (WHERE enabled AND health = 'degraded')::int AS degraded
      FROM sources
    `;
    const [runs] = await sql<Array<{ stuck_receipts: number; unknown_deliveries: number; failed_articles: number }>>`
      SELECT (SELECT count(*)::int FROM receipts WHERE ${awaitingRelease()}) AS stuck_receipts,
             (SELECT count(*)::int FROM deliveries WHERE status = 'unknown') AS unknown_deliveries,
             (SELECT count(*)::int FROM articles WHERE processing_state = 'failed') AS failed_articles
    `;
    const [apr] = await sql<Array<{ pending: number }>>`
      SELECT count(*)::int AS pending FROM admin_approvals WHERE status = 'pending_human' AND expires_at > now()
    `;
    const [tok] = await sql<Array<{ active: number }>>`
      SELECT count(*)::int AS active FROM service_tokens WHERE revoked_at IS NULL AND expires_at > now()
    `;
    const auditPage = await listAudit({ page: 1 });
    return {
      health: {
        dbOk: dbCheck?.ok === 1,
        release: process.env.AIHOT_RELEASE ?? null,
        commit: resolveCommitSha(),
        adminMcpEnabled: config.adminMcpEnabled,
      },
      sources: src!,
      runs: {
        stuckReceipts: runs!.stuck_receipts,
        unknownDeliveries: runs!.unknown_deliveries,
        failedArticles: runs!.failed_articles,
      },
      approvals: { pending: apr!.pending },
      tokens: { active: tok!.active },
      recentAudit: auditPage.rows.slice(0, 10),
    };
  },

  readonlyConfig(principal: Principal): AdminConfigSnapshot {
    assertScope(principal, "config:read");
    return {
      site: {
        name: SITE.name,
        subject: SITE.subject,
        timezone: SITE.timezone,
        interfaceVersion: SITE.interfaceVersion,
        englishEnabled: ENGLISH !== null,
        adminMcpEnabled: config.adminMcpEnabled,
        auditHashChainEnabled: config.auditHashChainEnabled,
      },
      categories: CATEGORIES.map((c) => ({ key: c.key, label: categoryLabel(c.key, "en") })),
      topics: TOPICS.map((t) => ({ slug: t.slug, name: t.name, group: t.group })),
      selection: {
        thresholds: { ...SELECTION.thresholds },
        understandFloor: SELECTION.understandFloor,
        browseFloor: SELECTION.browseFloor,
      },
    };
  },

  // ---- IAM & Tokens (L0 for agents, Human-Only) ----
  async listTokens(principal: Principal) {
    assertHuman(principal, "listing service tokens");
    assertScope(principal, "iam:manage");
    return listServiceTokens();
  },
  async createToken(principal: Principal, input: CreateTokenInput, requestId?: string) {
    if (principal.actorType !== "human") {
      await auditRejected(principal.actor, principal.actorType, "iam.token_create", null, "L0 token creation forbidden for agents", { actorLabel: input.actorLabel }, requestId);
    }
    return createServiceToken(input, principal, requestId);
  },
  async revokeToken(principal: Principal, id: number, reason?: string, requestId?: string) {
    return revokeServiceToken(id, principal, reason, requestId);
  },

  // ---- Approvals (L1 read, L3 human decide) ----
  async listApprovals(principal: Principal, status?: string) {
    assertScope(principal, "approvals:read");
    return listApprovals(status);
  },
  async decideApproval(principal: Principal, id: string, decision: "approved" | "rejected", reason?: string, requestId?: string) {
    return decideApproval(id, decision, principal, reason, requestId);
  },

  // ---- Audit ----
  async listAudit(principal: Principal, filter: AuditListFilter) {
    assertScope(principal, "audit:read");
    return listAudit(filter);
  },

  // ---- Sources ----
  async listSources(principal: Principal, filters: SourceListFilters) {
    assertScope(principal, "sources:read");
    return listSources(filters);
  },
  async sourceDetail(principal: Principal, id: string) {
    assertScope(principal, "sources:read");
    return sourceDetail(id);
  },
  async previewSource(principal: Principal, draft: Parameters<typeof previewSource>[0]) {
    assertScope(principal, "sources:read");
    return previewSource(draft);
  },
  async previewStoredSource(principal: Principal, id: string) {
    assertScope(principal, "sources:read");
    return previewStoredSource(id);
  },
  async createSource(principal: Principal, input: Record<string, unknown>, meta: ExecMeta = {}) {
    const { enabled, dry_run: _d, approval_id: _a, idempotency_key: _k, reason: _r, ...sourcePayload } = input;
    // Agents may only create disabled drafts autonomously (L1); creating an already-enabled source requires L2.
    if (principal.actorType === "agent") {
      assertScope(principal, "sources:draft");
      if (enabled === true) {
        return runL2(principal, { ...meta, reason: meta.reason ?? String(input.reason ?? "") }, {
          action: "sources.create",
          subject: `source:${String(input.id ?? "new")}`,
          targetIds: [String(input.id ?? "new")],
          payload: sourcePayload,
          buildDiff: async () => ({
            diff: [{ path: "source", op: "add", before: null, after: sourcePayload }],
            warnings: ["Creating an enabled source starts automatic collection immediately."],
          }),
          execute: () => createSource(sourcePayload, principal.actor),
        });
      }
      const res = await createSource(sourcePayload, principal.actor);
      if (res.created && res.source.enabled !== false) {
        const [disabled] = await sql<Array<typeof res.source>>`
          UPDATE sources SET enabled = false WHERE id = ${res.source.id} RETURNING *
        `;
        if (disabled) return { created: true as const, source: disabled };
      }
      return res;
    }
    assertScope(principal, "sources:write");
    return createSource(sourcePayload, principal.actor);
  },
  async updateSource(principal: Principal, id: string, input: { patch: unknown; version: string; reason?: string }, meta: ExecMeta = {}) {
    assertScope(principal, "sources:write");
    if (principal.actorType === "agent") {
      const existing = await sourceDetail(id);
      return runL2(principal, { ...meta, reason: meta.reason ?? input.reason }, {
        action: "sources.update",
        subject: `source:${id}`,
        targetIds: [id],
        payload: input,
        buildDiff: async () => ({
          diff: [{ path: "patch", op: "replace", before: existing?.source ?? null, after: input.patch }],
          warnings: ["Modifying an existing source may affect active ingestion."],
        }),
        execute: () => updateSource(id, input, principal.actor),
      });
    }
    return updateSource(id, input, principal.actor);
  },
  async fetchNow(principal: Principal, id: string, meta: ExecMeta = {}) {
    assertScope(principal, "sources:run");
    if (principal.actorType === "agent") {
      const last = recentFetches.get(id) ?? 0;
      if (!meta.dryRun && Date.now() - last < FETCH_COOLDOWN_MS) {
        await auditRejected(principal.actor, principal.actorType, "sources.fetch_now", `source:${id}`, "Fetch cooldown active", undefined, meta.requestId);
        throw new ValidationError(`Source '${id}' fetch cooldown active (60s).`);
      }
      return runL2(principal, meta, {
        action: "sources.fetch_now",
        subject: `source:${id}`,
        targetIds: [id],
        payload: { id },
        buildDiff: async () => ({
          diff: [{ path: "manualFetch", op: "add", before: null, after: id }],
          warnings: ["Manual fetch performs outbound HTTP/API requests immediately."],
        }),
        execute: async () => {
          recentFetches.set(id, Date.now());
          return fetchNow(id, principal.actor);
        },
      });
    }
    return fetchNow(id, principal.actor);
  },

  // ---- Runs & Recovery ----
  async runsOverview(principal: Principal) {
    assertScope(principal, "ops:read");
    return runsOverview();
  },
  async requeueFailed(principal: Principal, input: { group: string | null; reason: string; maxItems?: number }, meta: ExecMeta = {}) {
    assertScope(principal, "ops:recover");
    const limit = input.maxItems ?? 10;
    if (principal.actorType === "agent") {
      if (limit > 10) {
        await auditRejected(principal.actor, principal.actorType, "ops.requeue_failed", null, "Bulk requeue > 10 is L3 human-only", input, meta.requestId);
        throw new ForbiddenError("Bulk requeue (> 10 articles) is L3 human-only.");
      }
      return runL2(principal, { ...meta, reason: input.reason }, {
        action: "ops.requeue_failed",
        subject: `group:${input.group ?? "all"}`,
        targetIds: [input.group ?? "all"],
        payload: input,
        buildDiff: async () => ({
          diff: [{ path: "requeue", op: "add", before: null, after: input }],
          warnings: [`Requeues up to ${limit} failed articles into pg-boss.`],
        }),
        execute: () => requeueFailedArticles({ group: input.group, reason: input.reason }, principal.actor),
      });
    }
    return requeueFailedArticles({ group: input.group, reason: input.reason }, principal.actor);
  },
  async releaseReceipt(principal: Principal, id: number, reason: string, meta: ExecMeta = {}) {
    assertScope(principal, "ops:recover");
    if (principal.actorType === "agent") {
      const [rec] = await sql<Array<{ id: number; status: string; billed: boolean | null }>>`
        SELECT id, status, (usage IS NOT NULL OR cost IS NOT NULL) AS billed FROM receipts WHERE id = ${id}
      `;
      if (rec && rec.billed !== false) {
        await auditRejected(principal.actor, principal.actorType, "ops.release_receipt", `receipt:${id}`, "Potentially billed receipt release is L3 human-only", undefined, meta.requestId);
        throw new ForbiddenError("Releasing a potentially billed receipt is L3 human-only.");
      }
      return runL2(principal, { ...meta, reason }, {
        action: "ops.release_receipt",
        subject: `receipt:${id}`,
        targetIds: [String(id)],
        payload: { id, reason },
        buildDiff: async () => ({ diff: [{ path: "status", op: "replace", before: rec?.status ?? "unknown", after: "released" }] }),
        execute: () => releaseReceipt(id, { billed: false, note: reason }, principal.actor),
      });
    }
    return releaseReceipt(id, { billed: null, note: reason }, principal.actor);
  },
  async resolveDelivery(principal: Principal, id: number, action: "sent" | "drop" | "resend", reason: string) {
    assertHuman(principal, "resolving unknown deliveries");
    assertScope(principal, "ops:recover");
    return resolveDelivery(id, { outcome: action, note: reason }, principal.actor);
  },

  // ---- Models & Budgets ----
  async modelsOverview(principal: Principal, days = 7) {
    assertScope(principal, "models:read");
    return modelsOverview(days);
  },
  async switchModel(principal: Principal, capability: string, model: string | null, reason: string, meta: ExecMeta = {}) {
    assertScope(principal, "models:write");
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason }, {
        action: "models.switch",
        subject: `capability:${capability}`,
        targetIds: [capability],
        payload: { capability, model, reason },
        buildDiff: async () => ({
          diff: [{ path: `models.${capability}`, op: "replace", before: "current", after: model }],
          warnings: ["Changes active LLM model routing for this pipeline step."],
        }),
        execute: () => switchModel(capability, model, reason, principal.actor),
      });
    }
    return switchModel(capability, model, reason, principal.actor);
  },
  async updateBudget(principal: Principal, service: string, input: { perMinute: number; perHour: number; perDay: number; reason: string }) {
    if (principal.actorType !== "human") {
      await auditRejected(principal.actor, principal.actorType, "budgets.update", `budget:${service}`, "L3 budget update forbidden for agents", input);
    }
    assertHuman(principal, "updating LLM/API budgets");
    assertScope(principal, "budgets:write");
    return updateBudget(service, input, principal.actor);
  },

  // ---- Content & Events ----
  async searchContent(principal: Principal, q: string) {
    assertScope(principal, "content:read");
    return searchContent(q);
  },
  async contentChain(principal: Principal, id: string) {
    assertScope(principal, "content:read");
    return contentChain(id);
  },
  async setVisibility(principal: Principal, id: string, input: { visibility: "public" | "summary-only" | "withdrawn"; reason: string; version: number }, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason: input.reason }, {
        action: "content.moderate",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { kind: "visibility", ...input },
        buildDiff: async () => ({ diff: [{ path: "visibility", op: "replace", before: "current", after: input.visibility }] }),
        execute: () => setVisibility(id, input, principal.actor),
      });
    }
    return setVisibility(id, input, principal.actor);
  },
  async setSeoIndexed(principal: Principal, id: string, input: { indexed: boolean; reason: string }, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason: input.reason }, {
        action: "content.moderate",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { kind: "seo", ...input },
        buildDiff: async () => ({ diff: [{ path: "seo_indexed", op: "replace", before: "current", after: input.indexed }] }),
        execute: () => setSeoIndexed(id, input, principal.actor),
      });
    }
    return setSeoIndexed(id, input, principal.actor);
  },
  async overrideFields(principal: Principal, id: string, input: { fields: unknown; clear?: string[]; reason: string; version: number }, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason: input.reason }, {
        action: "content.moderate",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { kind: "override", ...input },
        buildDiff: async () => ({ diff: [{ path: "fields", op: "replace", before: "current", after: input.fields }] }),
        execute: () => overrideFields(id, input, principal.actor),
      });
    }
    return overrideFields(id, input, principal.actor);
  },
  async rerunContent(principal: Principal, id: string, step: "extract" | "analyze" | "group" | "presentation", requestId: string, options: { preview?: boolean; version?: string } = {}, meta: ExecMeta = {}) {
    assertScope(principal, "content:rerun");
    if (principal.actorType === "agent") {
      return runL2(principal, meta, {
        action: "content.rerun",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { id, step, options },
        buildDiff: async () => ({ diff: [{ path: "rerun", op: "add", before: null, after: { id, step } }] }),
        execute: () => rerun(id, step, requestId, principal.actor, options),
      });
    }
    return rerun(id, step, requestId, principal.actor, options);
  },
  async detachFromFact(principal: Principal, id: string, reason: string, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason }, {
        action: "content.moderate",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { kind: "detach", id, reason },
        buildDiff: async () => ({ diff: [{ path: "fact_id", op: "remove", before: "attached", after: null }] }),
        execute: () => detachFromFact(id, reason, principal.actor),
      });
    }
    return detachFromFact(id, reason, principal.actor);
  },
  async mergeStories(principal: Principal, from: number, into: number, reason: string, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason }, {
        action: "content.moderate",
        subject: `story:${from}->${into}`,
        targetIds: [String(from), String(into)],
        payload: { kind: "merge", from, into, reason },
        buildDiff: async () => ({ diff: [{ path: "merged_into", op: "replace", before: null, after: into }] }),
        execute: () => mergeStories(from, into, reason, principal.actor),
      });
    }
    return mergeStories(from, into, reason, principal.actor);
  },

  // ---- Settings, Notifications & Feedback ----
  async settingsOverview(principal: Principal) {
    assertScope(principal, "settings:read");
    return settingsOverview();
  },
  async setTargetEnabled(principal: Principal, key: string, enabled: boolean, reason: string) {
    assertHuman(principal, "toggling external notification targets");
    assertScope(principal, "notify:write");
    return setTargetEnabled(key, enabled, reason, principal.actor);
  },
  async listFeedback(principal: Principal, f: Parameters<typeof listFeedback>[0]) {
    assertScope(principal, "feedback:read");
    return listFeedback(f);
  },
  async updateFeedback(principal: Principal, id: number, input: Parameters<typeof updateFeedback>[1], meta: ExecMeta = {}) {
    assertScope(principal, "feedback:write");
    if (principal.actorType === "agent") {
      return runL2(principal, meta, {
        action: "feedback.update",
        subject: `feedback:${id}`,
        targetIds: [String(id)],
        payload: { id, ...input },
        buildDiff: async () => ({ diff: [{ path: "feedback", op: "replace", before: "current", after: input }] }),
        execute: () => updateFeedback(id, input, principal.actor),
      });
    }
    return updateFeedback(id, input, principal.actor);
  },
  async eraseFeedback(principal: Principal, id: number, reason: string) {
    assertHuman(principal, "erasing feedback PII");
    assertScope(principal, "feedback:erase");
    return eraseFeedback(id, reason, principal.actor);
  },
};
