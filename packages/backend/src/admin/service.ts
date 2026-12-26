// Shared AdminService facade used by Admin UI, REST /api/admin/*, and Admin MCP (/api/admin/mcp).
import type {
  AdminApprovalEvidence,
  AdminApprovalResourceUrl,
  AdminConfigSnapshot,
  AdminSystemOverview,
  ApprovalDiffEntry,
  BeforeJson,
  ConfigPayload,
  DryRunResult,
  Principal,
} from "@aihot/contracts/admin";
import { buildSourceApprovalEvidence } from "./evidence.ts";
import {
  buildConfigDiff,
  createConfigDraft,
  getConfigVersion,
  listConfigSetsAndVersions,
  publishConfigVersion,
  rollbackConfigVersion,
  validateConfigVersion,
} from "./config-registry.ts";
import {
  invalidateConfigCache,
  loadActiveConfig,
  parseConfigPayloadJson,
} from "../site/registry.ts";
import { ENGLISH } from "@aihot/contracts/english";
import { resolveCommitSha } from "@aihot/contracts/release";
import { categoryLabel } from "@aihot/contracts/taxonomy";
import { CATEGORIES } from "@aihot/industry/taxonomy";
import { SELECTION } from "@aihot/industry/selection";
import { TOPICS } from "../publication/topics.ts";
import { SITE } from "@aihot/site";
import { audit, auditRejected, listAudit, type AuditListFilter } from "../audit.ts";
import { config } from "../config.ts";
import { sql, type Db } from "../db.ts";
import { invalidateEnglishIdleMark } from "../editorial/english.ts";
import { failureGroupSql } from "../jobs/content.ts";
import { getModelOverride, invalidateModelCache } from "../editorial/models.ts";
import { detachFromFact, invalidateDetach, mergeStories } from "../events/corrections.ts";
import { computeHotRanking } from "../events/hot.ts";
import { activeEditorialIndex } from "../events/index.ts";
import { resolveDelivery } from "../notify/deliver.ts";
import { releaseReceipt } from "../operations/recover.ts";
import { awaitingRelease } from "../providers/receipts.ts";
import { computeParamsHash, consumeApproval, createApprovalRequest, decideApproval, getIdempotentResponse, listApprovals, validateApproval, withIdempotency } from "./approvals.ts";
import {
  applyPresentationRefresh,
  contentChain,
  overrideFields,
  preparePresentationRefresh,
  rerun,
  searchContent,
  setSeoIndexed,
  setVisibility,
  type PreparedPresentationRefresh,
} from "./content.ts";
import { eraseFeedback, listFeedback, updateFeedback } from "./feedback.ts";
import {
  applyArchiveResearchReport,
  applyPublishResearchReport,
  getAdminResearchReport,
  listAdminResearchReports,
} from "./research-reports.ts";
import { modelsOverview, switchModel } from "./models.ts";
import { assertHuman, assertScope, ForbiddenError, ValidationError } from "./principal.ts";
import { requeueFailedArticles, runsOverview } from "./runs.ts";
import { createDataApiKey, listDataApiOverview, updateDataApiKey, updateDataApiPlan } from "./data-api.ts";
import { setTargetEnabled, settingsOverview, updateBudget } from "./settings.ts";
import { saveSiteAppearance, saveUiLocaleSettings, validateThemePalette } from "../site/ui-settings.ts";
import type { SiteAppearance } from "@aihot/contracts/site";
import { createSource, deleteSource, fetchNow, listSources, previewSource, previewStoredSource, sourceDetail, updateSource, type SourceListFilters } from "./sources.ts";
import { createServiceToken, listServiceTokens, revokeServiceToken, updateServiceTokenScopes, type CreateTokenInput } from "./tokens.ts";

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
    buildDiff: () => Promise<{
      diff: ApprovalDiffEntry[];
      warnings?: string[];
      riskLevel?: string;
      resourceUrls?: AdminApprovalResourceUrl[];
      evidence?: AdminApprovalEvidence;
    }>;
    preExecute?: () => Promise<{ shortCircuit: true; value: T } | { shortCircuit: false }>;
    execute: (tx: Db) => Promise<T>;
    afterCommit?: (res: T) => Promise<void> | void;
  },
): Promise<BeforeJson<DryRunResult> | T> {
  if (meta.dryRun) {
    const { diff, warnings = [], riskLevel = "l2_approval_required", resourceUrls, evidence } = await spec.buildDiff();
    const impactSummary = {
      affectedCount: Math.max(spec.targetIds.length, 1),
      riskLevel,
      warnings,
      ...(resourceUrls?.length ? { resourceUrls } : {}),
      ...(evidence ? { evidence } : {}),
    };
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
  if (spec.preExecute) {
    const cached = await getIdempotentResponse<T>(principal.actor, spec.action, meta.idempotencyKey, paramsHash);
    if (cached.hit) return cached.response;
    if (principal.actorType === "agent") {
      await validateApproval(meta.approvalId, principal, {
        action: spec.action,
        subject: spec.subject,
        targetIds: spec.targetIds,
        payload: spec.payload,
      }, meta.requestId);
    }
    const pre = await spec.preExecute();
    if (pre.shortCircuit) return pre.value;
  }

  return withIdempotency(
    principal.actor,
    spec.action,
    meta.idempotencyKey,
    paramsHash,
    async (tx) => {
      if (principal.actorType === "agent") {
        await consumeApproval(meta.approvalId, principal, {
          action: spec.action,
          subject: spec.subject,
          targetIds: spec.targetIds,
          payload: spec.payload,
        }, tx, meta.requestId);
      }
      const res = await spec.execute(tx);
      if (principal.actorType === "agent" && meta.approvalId) {
        await audit(principal.actor, `${spec.action}.confirmed`, spec.subject, meta.reason ?? "Executed approved L2 request", null, { approvalId: meta.approvalId }, {
          db: tx,
          actorType: principal.actorType,
          approvalRef: meta.approvalId,
          requestId: meta.requestId,
        });
      }
      return res;
    },
    spec.afterCommit ? { afterCommit: spec.afterCommit } : undefined,
  );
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

  async configRegistry(principal: Principal, configKey = "default"): Promise<AdminConfigSnapshot> {
    assertScope(principal, "config:read");
    const active = await loadActiveConfig(configKey);
    const { sets, versions } = await listConfigSetsAndVersions(configKey);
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
      categories: active.payload.categories.map((c) => ({ key: c.key, label: c.label })),
      topics: active.payload.topics.items.map((t) => ({ slug: t.slug, name: t.name, group: t.group })),
      selection: {
        thresholds: { ...active.payload.selection.thresholds },
        understandFloor: active.payload.selection.understandFloor,
        browseFloor: active.payload.selection.browseFloor,
      },
      registry: {
        source: active.source,
        configKey: active.configKey,
        activeVersionId: active.versionId,
        activeVersionNum: active.versionNum,
        sets,
        versions,
        activePayload: active.payload,
      },
    };
  },

  async listConfigSets(principal: Principal, configKey = "default") {
    assertScope(principal, "config:read");
    const active = await loadActiveConfig(configKey);
    const { sets, versions } = await listConfigSetsAndVersions(configKey);
    return {
      source: active.source,
      configKey: active.configKey,
      activeVersionId: active.versionId,
      activeVersionNum: active.versionNum,
      sets,
      versions,
    };
  },

  async getConfigVersion(principal: Principal, versionId: string) {
    assertScope(principal, "config:read");
    const version = await getConfigVersion(versionId);
    if (!version) throw new Error(`Config version ${versionId} not found`);
    return version;
  },

  async createConfigDraft(
    principal: Principal,
    input: { configKey?: string; payload?: ConfigPayload; payloadJson?: string; reason?: string },
    meta: ExecMeta = {},
  ) {
    assertScope(principal, "config:draft");
    const payload = input.payload ?? (input.payloadJson ? parseConfigPayloadJson(input.payloadJson) : undefined);
    const draft = await createConfigDraft({
      configKey: input.configKey ?? "default",
      payload,
      createdBy: principal.actor,
    });
    await audit(principal.actor, "config.create_draft", `config_version:${draft.id}`, input.reason ?? meta.reason ?? "Created config draft", null, { versionNum: draft.version_num, configSetId: draft.config_set_id }, {
      actorType: principal.actorType,
      requestId: meta.requestId,
    });
    return draft;
  },

  async validateConfigVersion(principal: Principal, versionId: string, meta: ExecMeta = {}) {
    assertScope(principal, "config:draft");
    const updated = await validateConfigVersion(versionId);
    await audit(principal.actor, "config.validate", `config_version:${versionId}`, meta.reason ?? "Validated config version", null, { status: updated.status, report: updated.validation_report }, {
      actorType: principal.actorType,
      requestId: meta.requestId,
    });
    return updated;
  },

  async publishConfigVersion(principal: Principal, versionId: string, meta: ExecMeta = {}) {
    assertScope(principal, "config:write");
    const target = await getConfigVersion(versionId);
    if (!target) throw new Error(`Config version ${versionId} not found`);
    if (target.status !== "validated") {
      throw new ValidationError(`Config version ${versionId} must be validated before publishing (status=${target.status})`);
    }
    return runL2(principal, meta, {
      action: "config.publish",
      subject: `config_version:${versionId}`,
      targetIds: [versionId],
      payload: { versionId },
      buildDiff: async () => {
        const active = await loadActiveConfig("default");
        const { diff, warnings } = buildConfigDiff(active.payload, target.payload);
        return {
          diff,
          warnings,
          riskLevel: "l2_approval_required",
          resourceUrls: [{ label: "Config Registry", url: "/admin/config" }],
          evidence: {
            safetyChecks: [
              { label: "Validation status", ok: target.status === "validated", detail: `v${target.version_num} status=${target.status}` },
              { label: "Categories count", ok: target.payload.categories.length > 0, detail: `${target.payload.categories.length} categories` },
            ],
          },
        };
      },
      execute: async (tx) => {
        const published = await publishConfigVersion(versionId, principal.actor, meta.approvalId ?? null, tx);
        await audit(principal.actor, "config.publish", `config_version:${versionId}`, meta.reason ?? "Published config version", null, { versionNum: published.version_num }, {
          db: tx,
          actorType: principal.actorType,
          approvalRef: meta.approvalId ?? null,
          requestId: meta.requestId,
        });
        return published;
      },
      afterCommit: () => {
        invalidateConfigCache();
      },
    });
  },

  async rollbackConfigVersion(principal: Principal, versionId: string, meta: ExecMeta = {}) {
    assertScope(principal, "config:write");
    const target = await getConfigVersion(versionId);
    if (!target) throw new Error(`Config version ${versionId} not found`);
    if (target.status !== "published") {
      throw new ValidationError(`Rollback target ${versionId} must be an earlier published version (status=${target.status})`);
    }
    return runL2(principal, meta, {
      action: "config.rollback",
      subject: `config_version:${versionId}`,
      targetIds: [versionId],
      payload: { versionId },
      buildDiff: async () => {
        const active = await loadActiveConfig("default");
        const { diff, warnings } = buildConfigDiff(active.payload, target.payload);
        return {
          diff,
          warnings,
          riskLevel: "l2_approval_required",
          resourceUrls: [{ label: "Config Registry", url: "/admin/config" }],
          evidence: {
            safetyChecks: [
              { label: "Published version", ok: target.status === "published", detail: `Rollback to v${target.version_num}` },
            ],
          },
        };
      },
      execute: async (tx) => {
        const rolledBack = await rollbackConfigVersion(versionId, tx);
        await audit(principal.actor, "config.rollback", `config_version:${versionId}`, meta.reason ?? "Rolled back config version", null, { versionNum: rolledBack.version_num }, {
          db: tx,
          actorType: principal.actorType,
          approvalRef: meta.approvalId ?? null,
          requestId: meta.requestId,
        });
        return rolledBack;
      },
      afterCommit: () => {
        invalidateConfigCache();
      },
    });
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
  async updateTokenScopes(principal: Principal, id: number, scopes: string[], reason?: string, requestId?: string) {
    if (principal.actorType !== "human") {
      await auditRejected(principal.actor, principal.actorType, "iam.token_update_scopes", `token:${id}`, "L0 token scope update forbidden for agents", { scopes }, requestId);
    }
    return updateServiceTokenScopes(id, scopes, principal, reason, requestId);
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
        assertScope(principal, "sources:write");
        const enabledPayload = { ...sourcePayload, enabled: true };
        return runL2(principal, { ...meta, reason: meta.reason ?? String(input.reason ?? "") }, {
          action: "sources.create",
          subject: `source:${String(input.id ?? "new")}`,
          targetIds: [String(input.id ?? "new")],
          payload: enabledPayload,
          buildDiff: async () => {
            const ev = await buildSourceApprovalEvidence(
              {
                id: String(input.id ?? "new"),
                kind: String(sourcePayload.kind ?? "rss"),
                config: sourcePayload.config,
                tier: typeof sourcePayload.tier === "string" ? sourcePayload.tier : "T2",
                participation_mode: typeof sourcePayload.participation_mode === "string" ? sourcePayload.participation_mode : "editorial",
              },
              false,
              () => previewSource({
                id: String(input.id ?? "new"),
                kind: (sourcePayload.kind ?? "rss") as "rss" | "web_list" | "json_list",
                config: (sourcePayload.config ?? {}) as Record<string, unknown>,
              } as Parameters<typeof previewSource>[0]),
            );
            return {
              diff: [{ path: "source", op: "add", before: null, after: enabledPayload }],
              warnings: ["Creating an enabled source starts automatic collection immediately.", ...ev.warnings],
              riskLevel: ev.riskLevel,
              resourceUrls: ev.resourceUrls,
              evidence: ev.evidence,
            };
          },
          execute: (tx) => createSource(enabledPayload, principal.actor, tx),
        });
      }
      return createSource({ ...sourcePayload, enabled: false }, principal.actor);
    }
    assertScope(principal, "sources:write");
    return createSource(enabled === undefined ? sourcePayload : { ...sourcePayload, enabled }, principal.actor);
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
        buildDiff: async () => {
          const src = existing?.source;
          const patch = (input.patch ?? {}) as Record<string, unknown>;
          const mergedKind = String(patch.kind ?? src?.kind ?? "rss") as "rss" | "web_list" | "json_list";
          const mergedConfig = (patch.config ?? src?.config ?? {}) as Record<string, unknown>;
          const ev = await buildSourceApprovalEvidence(
            {
              id,
              kind: mergedKind,
              config: mergedConfig,
              tier: String(patch.tier ?? src?.tier ?? "T2"),
              selection_class: (patch.selection_class as string | null | undefined) ?? src?.selection_class,
              participation_mode: String(patch.participation_mode ?? src?.participation_mode ?? "editorial"),
            },
            Boolean(src),
            () => (patch.config || patch.kind)
              ? previewSource({ id, kind: mergedKind, config: mergedConfig } as Parameters<typeof previewSource>[0])
              : previewStoredSource(id),
          );
          const beforePatch = src
            ? Object.fromEntries(Object.keys(patch).map((k) => [k, (src as Record<string, unknown>)[k]]))
            : null;
          return {
            diff: [{ path: "patch", op: "replace", before: beforePatch, after: input.patch }],
            warnings: ["Modifying an existing source may affect active ingestion.", ...ev.warnings],
            riskLevel: ev.riskLevel,
            resourceUrls: ev.resourceUrls,
            evidence: ev.evidence,
          };
        },
        execute: (tx) => updateSource(id, input, principal.actor, tx),
      });
    }
    return updateSource(id, input, principal.actor);
  },
  async deleteSource(principal: Principal, id: string, reason?: string, requestId?: string) {
    assertHuman(principal, "deleting a source");
    assertScope(principal, "sources:write");
    return deleteSource(id, principal.actor, reason, requestId);
  },
  async fetchNow(principal: Principal, id: string, meta: ExecMeta = {}) {
    assertScope(principal, "sources:run");
    if (principal.actorType === "agent") {
      return runL2(principal, meta, {
        action: "sources.fetch_now",
        subject: `source:${id}`,
        targetIds: [id],
        payload: { id },
        buildDiff: async () => {
          const existing = await sourceDetail(id);
          const src = existing?.source;
          const ev = await buildSourceApprovalEvidence(
            { id, kind: src?.kind, config: src?.config, tier: src?.tier, selection_class: src?.selection_class, participation_mode: src?.participation_mode },
            Boolean(src),
            () => previewStoredSource(id),
          );
          return {
            diff: [{ path: "manualFetch", op: "add", before: null, after: id }],
            warnings: ["Manual fetch performs outbound HTTP/API requests immediately.", ...ev.warnings],
            riskLevel: ev.riskLevel,
            resourceUrls: ev.resourceUrls,
            evidence: ev.evidence,
          };
        },
        execute: async (tx) => {
          const last = recentFetches.get(id) ?? 0;
          if (Date.now() - last < FETCH_COOLDOWN_MS) {
            await auditRejected(principal.actor, principal.actorType, "sources.fetch_now", `source:${id}`, "Fetch cooldown active", undefined, meta.requestId);
            throw new ValidationError(`Source '${id}' fetch cooldown active (60s).`);
          }
          return fetchNow(id, principal.actor, tx);
        },
        afterCommit: (res) => { if (res) recentFetches.set(id, Date.now()); },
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
    if (input.maxItems !== undefined && (!Number.isInteger(input.maxItems) || input.maxItems < 1)) {
      throw new ValidationError("maxItems must be a positive integer.");
    }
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
        buildDiff: async () => {
          const [{ cnt }] = await sql<Array<{ cnt: number }>>`
            SELECT count(*)::int AS cnt FROM articles
            WHERE processing_state = 'failed'${input.group ? sql` AND ${failureGroupSql()} = ${input.group}` : sql``}
          `;
          return {
            diff: [{ path: "requeue", op: "add", before: { failedCount: cnt }, after: input }],
            warnings: [`Requeues up to ${limit} failed articles into pg-boss.`],
            resourceUrls: [{ label: "Runs & Recovery in Admin", url: "/admin/runs" }],
            evidence: {
              previewCount: cnt,
              safetyChecks: [
                { label: "Batch limit", ok: limit <= 10, detail: `Requested maxItems=${limit} (L2 limit ≤ 10)` },
                { label: "Scope", ok: true, detail: `Group: ${input.group ?? "all"} (${cnt} failed)` },
              ],
            },
          };
        },
        execute: (tx) => requeueFailedArticles({ group: input.group, reason: input.reason, maxItems: limit }, principal.actor, tx),
      });
    }
    return requeueFailedArticles({ group: input.group, reason: input.reason, maxItems: input.maxItems }, principal.actor);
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
        buildDiff: async () => ({
          diff: [{ path: "status", op: "replace", before: rec?.status ?? "unknown", after: "released" }],
          resourceUrls: [{ label: "Runs & Recovery in Admin", url: "/admin/runs" }],
          evidence: {
            safetyChecks: [
              { label: "Unbilled receipt", ok: rec?.billed === false, detail: rec ? `status=${rec.status}, billed=${String(rec.billed)}` : "Receipt not found" },
            ],
          },
        }),
        execute: (tx) => releaseReceipt(id, { billed: false, note: reason }, principal.actor, tx),
        afterCommit: (released) => { if (released) invalidateEnglishIdleMark(); },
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
        buildDiff: async () => {
          const beforeModel = (await getModelOverride(capability)) ?? "default";
          return {
            diff: [{ path: `models.${capability}`, op: "replace", before: beforeModel, after: model }],
            warnings: ["Changes active LLM model routing for this pipeline step."],
            resourceUrls: [{ label: "Models & Budgets in Admin", url: "/admin/models" }],
            evidence: {
              safetyChecks: [
                { label: "Capability routing", ok: true, detail: `Capability "${capability}": "${beforeModel}" -> "${model ?? "default"}"` },
              ],
            },
          };
        },
        execute: (tx) => switchModel(capability, model, reason, principal.actor, tx),
        afterCommit: () => { invalidateModelCache(); },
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
      let hot = false;
      return runL2(principal, { ...meta, reason: input.reason }, {
        action: "content.moderate",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { kind: "visibility", ...input },
        buildDiff: async () => {
          const [pub] = await sql<Array<{ visibility: string; title: string | null }>>`
            SELECT visibility, title FROM publications WHERE article_id = ${id}
          `.catch(() => []);
          return {
            diff: [{ path: "visibility", op: "replace", before: pub?.visibility ?? "unknown", after: input.visibility }],
            resourceUrls: [{ label: "Article in Admin", url: `/admin/content/${encodeURIComponent(id)}` }],
            evidence: {
              safetyChecks: [
                { label: "Visibility change", ok: input.visibility !== "withdrawn", detail: `${pub?.title ?? id}: ${pub?.visibility ?? "unknown"} -> ${input.visibility}` },
              ],
            },
          };
        },
        execute: (tx) => setVisibility(id, input, principal.actor, tx, () => { hot = true; }),
        afterCommit: async () => { if (hot) await computeHotRanking(); },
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
        buildDiff: async () => {
          const [pub] = await sql<Array<{ seo_excluded_at: Date | null; title: string | null }>>`
            SELECT seo_excluded_at, title FROM publications WHERE article_id = ${id}
          `.catch(() => []);
          const wasIndexed = pub ? pub.seo_excluded_at === null : null;
          return {
            diff: [{ path: "seo_indexed", op: "replace", before: wasIndexed, after: input.indexed }],
            resourceUrls: [{ label: "Article in Admin", url: `/admin/content/${encodeURIComponent(id)}` }],
            evidence: {
              safetyChecks: [
                { label: "SEO indexing", ok: true, detail: `${pub?.title ?? id}: indexed ${String(wasIndexed)} -> ${String(input.indexed)}` },
              ],
            },
          };
        },
        execute: (tx) => setSeoIndexed(id, input, principal.actor, tx),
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
        buildDiff: async () => {
          const [ov] = await sql<Array<{ fields: unknown }>>`
            SELECT fields FROM editorial_overrides WHERE article_id = ${id}
          `.catch(() => []);
          return {
            diff: [{ path: "fields", op: "replace", before: ov?.fields ?? {}, after: input.fields }],
            resourceUrls: [{ label: "Article in Admin", url: `/admin/content/${encodeURIComponent(id)}` }],
            evidence: {
              safetyChecks: [
                { label: "Editorial override", ok: true, detail: `Override fields on article ${id} (version=${input.version})` },
              ],
            },
          };
        },
        execute: (tx) => overrideFields(id, input, principal.actor, tx),
      });
    }
    return overrideFields(id, input, principal.actor);
  },
  async rerunContent(principal: Principal, id: string, step: "extract" | "analyze" | "group" | "presentation", requestId: string, options: { preview?: boolean; version?: string } = {}, meta: ExecMeta = {}) {
    assertScope(principal, "content:rerun");
    if (principal.actorType === "agent") {
      if (step === "presentation" && options.preview === true) {
        return rerun(id, step, requestId, principal.actor, options);
      }
      let prepared: PreparedPresentationRefresh | null = null;
      let invalidateGroup: (() => void) | null = null;
      return runL2(principal, meta, {
        action: "content.rerun",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { id, step, options },
        buildDiff: async () => {
          const [art] = await sql<Array<{ title: string | null; processing_state: string | null }>>`
            SELECT title, processing_state FROM articles WHERE id = ${id}
          `;
          return {
            diff: [{ path: "rerun", op: "add", before: art?.processing_state ?? null, after: { id, step } }],
            resourceUrls: [{ label: "Article in Admin", url: `/admin/content/${encodeURIComponent(id)}` }],
            evidence: {
              safetyChecks: [
                { label: "Pipeline rerun", ok: true, detail: `${art?.title ?? id}: step=${step}, state=${art?.processing_state ?? "unknown"}` },
              ],
            },
          };
        },
        ...(step === "presentation"
          ? {
              preExecute: async () => {
                // Outbound HTTP for presentation refresh runs only after idempotency/approval pre-checks pass, and outside any DB transaction.
                prepared = await preparePresentationRefresh(id, options, requestId, principal.actor);
                if (!prepared) return { shortCircuit: true, value: null };
                if (prepared.kind === "immediate") return { shortCircuit: true, value: prepared.result };
                return { shortCircuit: false };
              },
            }
          : {}),
        execute: async (tx): Promise<Awaited<ReturnType<typeof rerun>>> =>
          step === "presentation"
            ? applyPresentationRefresh(id, prepared, requestId, principal.actor, tx)
            : rerun(id, step, requestId, principal.actor, options, tx, (fn) => { invalidateGroup = fn; }),
        ...(step === "group" ? { afterCommit: () => { invalidateGroup?.(); } } : {}),
      });
    }
    return rerun(id, step, requestId, principal.actor, options);
  },
  async detachFromFact(principal: Principal, id: string, reason: string, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    if (principal.actorType === "agent") {
      let invalidation: { facts: number[]; stories: number[] } | null = null;
      return runL2(principal, { ...meta, reason }, {
        action: "content.moderate",
        subject: `article:${id}`,
        targetIds: [id],
        payload: { kind: "detach", id, reason },
        buildDiff: async () => {
          const [art] = await sql<Array<{ title: string | null; fact_ids: number[] | null }>>`
            SELECT a.title,
                   (SELECT array_agg(fa.fact_id ORDER BY fa.fact_id) FROM fact_articles fa WHERE fa.article_id = a.id) AS fact_ids
            FROM articles a
            WHERE a.id = ${id}
          `;
          const factIds = art?.fact_ids ?? [];
          return {
            diff: [{ path: "fact_id", op: "remove", before: factIds.length ? factIds : null, after: null }],
            resourceUrls: [{ label: "Article in Admin", url: `/admin/content/${encodeURIComponent(id)}` }],
            evidence: {
              safetyChecks: [
                { label: "Detach from fact", ok: true, detail: `${art?.title ?? id}: fact_ids=${factIds.length ? factIds.join(",") : "none"}` },
              ],
            },
          };
        },
        execute: (tx) => detachFromFact(id, reason, principal.actor, tx, (info) => { invalidation = info; }),
        afterCommit: () => { if (invalidation) invalidateDetach(id, invalidation.facts, invalidation.stories); },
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
        buildDiff: async () => {
          const rows = await sql<Array<{ id: number; title: string | null; merged_into: number | null }>>`
            SELECT id, title, merged_into FROM stories WHERE id IN (${from}, ${into})
          `.catch(() => []);
          const srcStory = rows.find((r) => r.id === from);
          const dstStory = rows.find((r) => r.id === into);
          return {
            diff: [{ path: "merged_into", op: "replace", before: srcStory?.merged_into ?? null, after: into }],
            resourceUrls: [{ label: "Content in Admin", url: "/admin/content" }],
            evidence: {
              safetyChecks: [
                { label: "Merge stories", ok: from !== into && Boolean(srcStory) && Boolean(dstStory), detail: `"${srcStory?.title ?? from}" (#${from}) -> "${dstStory?.title ?? into}" (#${into})` },
              ],
            },
          };
        },
        execute: (tx) => mergeStories(from, into, reason, principal.actor, tx),
        afterCommit: (res) => { if (res) activeEditorialIndex.mergeStory(from, into); },
      });
    }
    return mergeStories(from, into, reason, principal.actor);
  },

  // ---- Settings, Notifications & Feedback ----
  async settingsOverview(principal: Principal) {
    assertScope(principal, "settings:read");
    return settingsOverview();
  },
  async updateUiLocales(principal: Principal, input: { public?: string[]; admin?: string[] }, reason: string) {
    assertHuman(principal, "updating enabled UI locales");
    assertScope(principal, "settings:write");
    if (!reason?.trim()) throw new ValidationError("reason is required");
    return saveUiLocaleSettings(input, reason, principal.actor);
  },
  async updateSiteAppearance(principal: Principal, input: Partial<SiteAppearance>, reason: string) {
    assertHuman(principal, "updating site appearance");
    assertScope(principal, "settings:write");
    if (!reason?.trim()) throw new ValidationError("reason is required");
    if (input.mode === "custom") {
      const errs = [
        ...validateThemePalette(input.light),
        ...(input.dark !== undefined ? validateThemePalette(input.dark) : []),
      ];
      if (errs.length > 0) throw new ValidationError(errs.join("; "));
    }
    return saveSiteAppearance(input, reason, principal.actor);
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
        buildDiff: async () => {
          const [fb] = await sql<Array<{ status: string; note: string | null }>>`
            SELECT status, note FROM feedback WHERE id = ${id}
          `.catch(() => []);
          return {
            diff: [{ path: "feedback", op: "replace", before: fb ? { status: fb.status, note: fb.note } : null, after: { status: input.status, note: input.note ?? null } }],
            resourceUrls: [{ label: "Feedback in Admin", url: "/admin/feedback" }],
            evidence: {
              safetyChecks: [
                { label: "Feedback triage", ok: true, detail: `Feedback #${id}: ${fb?.status ?? "unknown"} -> ${input.status}` },
              ],
            },
          };
        },
        execute: (tx) => updateFeedback(id, input, principal.actor, tx),
      });
    }
    return updateFeedback(id, input, principal.actor);
  },
  async eraseFeedback(principal: Principal, id: number, reason: string) {
    assertHuman(principal, "erasing feedback PII");
    assertScope(principal, "feedback:erase");
    return eraseFeedback(id, reason, principal.actor);
  },

  // ---- Data API Plans, Keys & Quotas (L3 Human-Only for writes) ----
  async dataApiOverview(principal: Principal) {
    assertScope(principal, "settings:read");
    return listDataApiOverview();
  },
  async createDataApiKey(
    principal: Principal,
    input: { actorLabel: string; orgName?: string; planSlug: string; ttlDays?: number; reason?: string },
    requestId?: string,
  ) {
    assertHuman(principal, "creating Data API keys");
    assertScope(principal, "iam:manage");
    return createDataApiKey(input, principal, requestId);
  },
  async updateDataApiKey(
    principal: Principal,
    tokenId: number,
    input: { planSlug?: string; orgName?: string; enabled?: boolean; reason: string },
    requestId?: string,
  ) {
    assertHuman(principal, "updating Data API keys");
    assertScope(principal, "iam:manage");
    return updateDataApiKey(tokenId, input, principal, requestId);
  },
  async updateDataApiPlan(
    principal: Principal,
    slug: string,
    input: { name?: string; rate_limit_rpm?: number; monthly_quota?: number; allowed_endpoints?: string[]; reason: string },
    requestId?: string,
  ) {
    assertHuman(principal, "updating Data API plans");
    assertScope(principal, "settings:write");
    return updateDataApiPlan(slug, input, principal, requestId);
  },

  // ---- Research Reports (L1 list, L2 publish/archive) ----
  async researchReportsOverview(principal: Principal) {
    assertScope(principal, "content:read");
    return listAdminResearchReports();
  },
  async publishResearchReport(principal: Principal, id: number, reason: string, meta: ExecMeta = {}) {
    assertScope(principal, "content:write");
    const existing = await getAdminResearchReport(id);
    if (!existing) return null;
    if (principal.actorType === "agent") {
      return runL2(principal, { ...meta, reason }, {
        action: "research_report.publish",
        subject: `research_report:${id}`,
        targetIds: [String(id)],
        payload: { id, slug: existing.slug, action: "publish", reason },
        buildDiff: async () => ({
          diff: [{ path: `research_reports.${existing.slug}.status`, op: "replace", before: existing.status, after: "published" }],
          warnings: [`Publishes research report "${existing.title_en}" (${existing.citation_count} verified citations) publicly at /reports/${existing.slug}.`],
          resourceUrls: [
            { label: "Research Reports Admin", url: "/admin/research-reports" },
            { label: "Report Public Preview", url: `/reports/${existing.slug}` },
          ],
          evidence: {
            safetyChecks: [
              { label: "Verified citations", ok: existing.citation_count > 0, detail: `${existing.citation_count} citations (${existing.generation_mode})` },
            ],
          },
        }),
        execute: (tx) => applyPublishResearchReport(tx, id, principal.actor),
      });
    }
    return sql.begin(async (tx) => {
      const updated = await applyPublishResearchReport(tx, id, principal.actor);
      await audit(
        principal.actor,
        "research_report.publish",
        `research_report:${id}`,
        reason,
        { status: existing.status },
        { status: "published", slug: existing.slug },
        { db: tx, requestId: meta.requestId },
      );
      return updated;
    });
  },
  async archiveResearchReport(principal: Principal, id: number, reason: string, requestId?: string) {
    assertHuman(principal, "archiving research reports");
    assertScope(principal, "content:write");
    const existing = await getAdminResearchReport(id);
    if (!existing) return null;
    return sql.begin(async (tx) => {
      const updated = await applyArchiveResearchReport(tx, id);
      await audit(
        principal.actor,
        "research_report.archive",
        `research_report:${id}`,
        reason,
        { status: existing.status },
        { status: "archived", slug: existing.slug },
        { db: tx, requestId },
      );
      return updated;
    });
  },
};
