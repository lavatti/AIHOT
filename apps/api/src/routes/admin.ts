// /api/admin/*: queries are GET, creation POST, edits PATCH, business commands POST.
// Every route goes through adminHandler (session + CSRF); manual changes are audited in the modules.
import { readFile } from "node:fs/promises";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AdminMe, AdminSourceUpdate } from "@aihot/contracts/admin";
import { actorOf } from "@aihot/backend/admin/auth";
import { navCounts } from "@aihot/backend/admin/navigation";
import { humanPrincipal } from "@aihot/backend/admin/principal";
import { AdminService } from "@aihot/backend/admin/service";
import { importSelectBenchRun, listSelectBenchRuns, selectBenchRun } from "@aihot/backend/admin/selectbench";
import { banFeedbackEmail, banSource, feedbackScreenshot, unbanSource } from "@aihot/backend/admin/feedback";
import { replaceContactQr } from "@aihot/backend/admin/settings";
import { importSourcesBatch } from "@aihot/backend/admin/sources-import";
import { clampedInt, sendProblem } from "../http/respond.ts";
import { adminHandler } from "./admin-auth.ts";

type Q = Record<string, string | undefined>;
const q = (req: FastifyRequest) => req.query as Q;
const body = <T = Record<string, unknown>>(req: FastifyRequest) => (req.body ?? {}) as T;
const param = (req: FastifyRequest, name: string) => (req.params as Record<string, string>)[name]!;
const notFound = (req: FastifyRequest, reply: FastifyReply) => sendProblem(req, reply, { status: 404, code: "not_found", detail: "Not found." });
const orNotFound = <T>(req: FastifyRequest, reply: FastifyReply, value: T | null) => (value === null || value === undefined ? notFound(req, reply) : value);
const page = (req: FastifyRequest) => clampedInt(q(req).page, 1, 10_000, 1);

function decodeImage(dataUrl: unknown): Buffer {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/s.exec(String(dataUrl ?? ""));
  if (!m) throw Object.assign(new Error("image must be a PNG, JPEG or WebP data URL"), { statusCode: 400 });
  return Buffer.from(m[2]!, "base64");
}

export function registerAdmin(app: FastifyInstance) {
  // Who is signed in, and the CSRF token the admin pages send with their writes.
  app.get("/api/admin/me", adminHandler(async (_req, _reply, admin): Promise<AdminMe> => ({ name: admin.name, csrf: admin.csrf, dev: admin.dev })));

  // Sources
  app.get("/api/admin/sources", adminHandler(async (req, _reply, admin) => {
    const f = q(req);
    return AdminService.listSources(humanPrincipal(admin), { q: f.q, kind: f.kind, health: f.health, mode: f.mode, use: f.use, enabled: f.enabled as "true" | "false" | undefined, page: page(req) });
  }));
  app.post("/api/admin/sources", adminHandler(async (req, _reply, admin) => AdminService.createSource(humanPrincipal(admin), body(req))));
  app.post("/api/admin/sources/preview", adminHandler(async (req, _reply, admin) => AdminService.previewSource(humanPrincipal(admin), body(req) as never)));
  app.post("/api/admin/sources/import", adminHandler(async (req, _reply, admin) => {
    const b = body<{ format?: "csv" | "opml" | "json"; content?: string; dryRun?: boolean; allowPaidListing?: boolean; defaultLongTail?: boolean; reason?: string }>(req);
    const format = b.format === "opml" || b.format === "json" ? b.format : "csv";
    return importSourcesBatch({
      format,
      content: String(b.content ?? ""),
      dryRun: b.dryRun !== false,
      allowPaidListing: b.allowPaidListing === true,
      defaultLongTail: b.defaultLongTail,
      reason: b.reason ? String(b.reason) : undefined,
    }, actorOf(admin));
  }));
  app.get("/api/admin/sources/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.sourceDetail(humanPrincipal(admin), param(req, "id")))));
  app.patch("/api/admin/sources/:id", adminHandler(async (req, reply, admin) => {
    const b = body<AdminSourceUpdate>(req);
    return orNotFound(req, reply, await AdminService.updateSource(humanPrincipal(admin), param(req, "id"), b));
  }));
  app.post("/api/admin/sources/:id/preview", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.previewStoredSource(humanPrincipal(admin), param(req, "id")))));
  app.post("/api/admin/sources/:id/fetch", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.fetchNow(humanPrincipal(admin), param(req, "id")))));
  app.delete("/api/admin/sources/:id", adminHandler(async (req, reply, admin) => {
    const reason = String(body(req).reason ?? q(req).reason ?? "Deleted via Admin UI");
    return orNotFound(req, reply, await AdminService.deleteSource(humanPrincipal(admin), param(req, "id"), reason, req.id));
  }));

  // Content and events
  app.get("/api/admin/content", adminHandler(async (req, _reply, admin) => ({ rows: await AdminService.searchContent(humanPrincipal(admin), q(req).q ?? "") })));
  app.get("/api/admin/content/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.contentChain(humanPrincipal(admin), param(req, "id")))));
  app.post("/api/admin/content/:id/visibility", adminHandler(async (req, _reply, admin) => AdminService.setVisibility(humanPrincipal(admin), param(req, "id"), body(req) as never)));
  app.post("/api/admin/content/:id/seo", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.setSeoIndexed(humanPrincipal(admin), param(req, "id"), body(req) as never))));
  app.post("/api/admin/content/:id/override", adminHandler(async (req, _reply, admin) => AdminService.overrideFields(humanPrincipal(admin), param(req, "id"), body(req) as never)));
  app.post("/api/admin/content/:id/rerun", adminHandler(async (req, reply, admin) => {
    const b = body<import("@aihot/contracts/admin").AdminRerun>(req);
    const requestId = String(req.headers["idempotency-key"] ?? "");
    return orNotFound(req, reply, await AdminService.rerunContent(humanPrincipal(admin), param(req, "id"), b.step, requestId, { preview: b.preview, version: b.version }));
  }));
  app.post("/api/admin/content/:id/detach", adminHandler(async (req, _reply, admin) => AdminService.detachFromFact(humanPrincipal(admin), param(req, "id"), String(body(req).reason ?? ""))));
  app.post("/api/admin/stories/merge", adminHandler(async (req, _reply, admin) => {
    const b = body<{ from: number; into: number; reason: string }>(req);
    return AdminService.mergeStories(humanPrincipal(admin), Number(b.from), Number(b.into), b.reason);
  }));

  // Feedback
  app.get("/api/admin/feedback", adminHandler(async (req, _reply, admin) => {
    const f = q(req);
    return AdminService.listFeedback(humanPrincipal(admin), { status: f.status, kind: f.kind, idea: f.idea, q: f.q, page: page(req) });
  }));
  app.patch("/api/admin/feedback/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.updateFeedback(humanPrincipal(admin), Number(param(req, "id")), body(req) as never))));
  app.post("/api/admin/feedback/:id/erase", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await AdminService.eraseFeedback(humanPrincipal(admin), Number(param(req, "id")), String(body(req).reason ?? "")))));
  app.get("/api/admin/feedback/:id/screenshot", adminHandler(async (req, reply) => {
    const file = await feedbackScreenshot(Number(param(req, "id")));
    const data = file ? await readFile(file).catch(() => null) : null;
    if (!data) return notFound(req, reply);
    const ext = file!.split(".").pop();
    return reply.type(ext === "jpeg" || ext === "jpg" ? "image/jpeg" : `image/${ext}`).send(data);
  }));
  app.post("/api/admin/feedback-bans", adminHandler(async (req, reply, admin) => {
    const b = body<{ sourceHash: string; feedbackId?: number; reason: string }>(req);
    if (b.feedbackId !== undefined) await banFeedbackEmail(b.feedbackId, b.reason, actorOf(admin));
    else await banSource(b.sourceHash, b.reason, actorOf(admin));
    return reply.code(204).send();
  }));
  app.delete("/api/admin/feedback-bans/:hash", adminHandler(async (req, reply, admin) => {
    await unbanSource(param(req, "hash"), actorOf(admin));
    return reply.code(204).send();
  }));

  // Runs
  app.get("/api/admin/runs", adminHandler(async (_req, _reply, admin) => AdminService.runsOverview(humanPrincipal(admin))));
  app.post("/api/admin/receipts/:id/release", adminHandler(async (req, reply, admin) => {
    const b = body<{ note?: string; reason?: string }>(req);
    return orNotFound(req, reply, await AdminService.releaseReceipt(humanPrincipal(admin), Number(param(req, "id")), String(b.note ?? b.reason ?? "")));
  }));
  app.post("/api/admin/deliveries/:id/resolve", adminHandler(async (req, reply, admin) => {
    const b = body<{ outcome: "sent" | "drop" | "resend"; note: string }>(req);
    return orNotFound(req, reply, await AdminService.resolveDelivery(humanPrincipal(admin), Number(param(req, "id")), b.outcome, String(b.note ?? "")));
  }));
  app.post("/api/admin/processing/requeue", adminHandler(async (req, _reply, admin) => AdminService.requeueFailed(humanPrincipal(admin), body(req) as never)));

  // Settings
  app.get("/api/admin/settings", adminHandler(async (_req, _reply, admin) => AdminService.settingsOverview(humanPrincipal(admin))));
  app.put("/api/admin/settings/ui-locales", adminHandler(async (req, _reply, admin) => {
    const b = body<{ public?: string[]; admin?: string[]; enabled?: string[]; reason?: string }>(req);
    const pub = Array.isArray(b.public) ? b.public.map(String) : Array.isArray(b.enabled) ? b.enabled.map(String) : undefined;
    const adm = Array.isArray(b.admin) ? b.admin.map(String) : undefined;
    return AdminService.updateUiLocales(humanPrincipal(admin), { public: pub, admin: adm }, String(b.reason ?? ""));
  }));
  app.put("/api/admin/settings/appearance", adminHandler(async (req, _reply, admin) => {
    const b = body<{
      layout?: "default" | "editorial-hero";
      mode?: "default" | "custom";
      light?: { bg: string; surface: string; sidebar: string; accent: string };
      dark?: { bg: string; surface: string; sidebar: string; accent: string };
      reason?: string;
    }>(req);
    return AdminService.updateSiteAppearance(humanPrincipal(admin), { layout: b.layout, mode: b.mode, light: b.light, dark: b.dark }, String(b.reason ?? ""));
  }));
  app.post("/api/admin/settings/contact-qr", adminHandler(async (req, _reply, admin) => {
    const b = body<{ slot: "wechatQr" | "feishuQr"; image: string }>(req);
    return replaceContactQr({ slot: b.slot, data: decodeImage(b.image) }, actorOf(admin));
  }));
  app.post("/api/admin/notify-targets/:key", adminHandler(async (req, reply, admin) => {
    const b = body<{ enabled: boolean; reason: string }>(req);
    return orNotFound(req, reply, await AdminService.setTargetEnabled(humanPrincipal(admin), param(req, "key"), !!b.enabled, b.reason));
  }));
  app.put("/api/admin/budgets/:service", adminHandler(async (req, _reply, admin) => AdminService.updateBudget(humanPrincipal(admin), param(req, "service"), body(req) as never)));

  // Models and evaluation
  app.get("/api/admin/models", adminHandler(async (req, _reply, admin) => AdminService.modelsOverview(humanPrincipal(admin), clampedInt(q(req).days, 1, 90, 7))));
  app.post("/api/admin/models/:capability", adminHandler(async (req, _reply, admin) => {
    const b = body<{ model: string | null; reason: string }>(req);
    return AdminService.switchModel(humanPrincipal(admin), param(req, "capability"), b.model ?? null, String(b.reason ?? ""));
  }));

  // SelectBench
  app.get("/api/admin/selectbench", adminHandler(async () => ({ runs: await listSelectBenchRuns() })));
  app.get("/api/admin/selectbench/:id", adminHandler(async (req, reply) => {
    const f = q(req);
    return orNotFound(req, reply, await selectBenchRun(param(req, "id"), { model: f.model, outcome: f.outcome, stratum: f.stratum, disagree: f.disagree === "1" }));
  }));
  app.post("/api/admin/selectbench/import", adminHandler(async (req, _reply, admin) => {
    const b = body<{ label: string; report: unknown }>(req);
    return importSelectBenchRun(b.report, String(b.label || "Imported comparison run"), actorOf(admin));
  }));

  // Attention counts for the navigation, overview, config, tokens, approvals, and the audit trail.
  app.get("/api/admin/nav-counts", adminHandler(async () => navCounts()));
  app.get("/api/admin/overview", adminHandler(async (_req, _reply, admin) => AdminService.systemOverview(humanPrincipal(admin))));
  app.get("/api/admin/config", adminHandler(async (req, _reply, admin) => {
    const configKey = q(req).key ? String(q(req).key) : "default";
    return AdminService.configRegistry(humanPrincipal(admin), configKey);
  }));
  app.get("/api/admin/config/versions/:id", adminHandler(async (req, _reply, admin) => {
    return AdminService.getConfigVersion(humanPrincipal(admin), param(req, "id"));
  }));
  app.get("/api/admin/config/versions/:id/export", adminHandler(async (req, reply, admin) => {
    const v = await AdminService.getConfigVersion(humanPrincipal(admin), param(req, "id"));
    reply.header("Content-Type", "application/json; charset=utf-8");
    reply.header("Content-Disposition", `attachment; filename="config-v${v.version_num}.json"`);
    return JSON.stringify(v.payload, null, 2);
  }));
  app.post("/api/admin/config/drafts", adminHandler(async (req, reply, admin) => {
    const b = body<{ configKey?: string; payload?: unknown; payloadJson?: string; reason?: string }>(req);
    const draft = await AdminService.createConfigDraft(
      humanPrincipal(admin),
      { configKey: b.configKey, payload: b.payload as never, payloadJson: b.payloadJson, reason: b.reason },
      { requestId: req.id, reason: b.reason },
    );
    return reply.code(201).send(draft);
  }));
  app.post("/api/admin/config/versions/:id/validate", adminHandler(async (req, _reply, admin) => {
    const b = body<{ reason?: string }>(req);
    return AdminService.validateConfigVersion(humanPrincipal(admin), param(req, "id"), { requestId: req.id, reason: b.reason });
  }));
  app.post("/api/admin/config/versions/:id/publish", adminHandler(async (req, _reply, admin) => {
    const b = body<{ dry_run?: boolean; approval_id?: string; idempotency_key?: string; reason?: string }>(req);
    return AdminService.publishConfigVersion(humanPrincipal(admin), param(req, "id"), {
      dryRun: b.dry_run,
      approvalId: b.approval_id,
      idempotencyKey: b.idempotency_key,
      reason: b.reason,
      requestId: req.id,
    });
  }));
  app.post("/api/admin/config/versions/:id/rollback", adminHandler(async (req, _reply, admin) => {
    const b = body<{ dry_run?: boolean; approval_id?: string; idempotency_key?: string; reason?: string }>(req);
    return AdminService.rollbackConfigVersion(humanPrincipal(admin), param(req, "id"), {
      dryRun: b.dry_run,
      approvalId: b.approval_id,
      idempotencyKey: b.idempotency_key,
      reason: b.reason,
      requestId: req.id,
    });
  }));
  app.get("/api/admin/tokens", adminHandler(async (_req, _reply, admin) => ({ rows: await AdminService.listTokens(humanPrincipal(admin)) })));
  app.post("/api/admin/tokens", adminHandler(async (req, reply, admin) => {
    const b = body<{ actorLabel: string; role?: string; scopes: string[]; tenantScope?: string | null; ttlDays?: number; reason?: string }>(req);
    const created = await AdminService.createToken(humanPrincipal(admin), b, req.id);
    return reply.code(201).send(created);
  }));
  app.patch("/api/admin/tokens/:id", adminHandler(async (req, reply, admin) => {
    const id = Number(param(req, "id"));
    if (!Number.isInteger(id) || id <= 0) {
      return sendProblem(req, reply, { status: 400, code: "validation_error", detail: "Token id must be a positive integer." });
    }
    const b = body<{ scopes: string[]; reason?: string }>(req);
    const scopes = Array.isArray(b.scopes) ? b.scopes.map(String) : [];
    const reason = b.reason ? String(b.reason) : "Updated scopes via Admin UI";
    return orNotFound(req, reply, await AdminService.updateTokenScopes(humanPrincipal(admin), id, scopes, reason, req.id));
  }));
  app.delete("/api/admin/tokens/:id", adminHandler(async (req, reply, admin) => {
    const reason = String(body(req).reason ?? q(req).reason ?? "Revoked by operator");
    return orNotFound(req, reply, await AdminService.revokeToken(humanPrincipal(admin), Number(param(req, "id")), reason, req.id));
  }));
  app.get("/api/admin/approvals", adminHandler(async (req, _reply, admin) => ({
    rows: await AdminService.listApprovals(humanPrincipal(admin), q(req).status),
  })));
  app.post("/api/admin/approvals/:id/approve", adminHandler(async (req, reply, admin) => {
    const b = body<{ reason?: string }>(req);
    return orNotFound(req, reply, await AdminService.decideApproval(humanPrincipal(admin), param(req, "id"), "approved", b.reason, req.id));
  }));
  app.post("/api/admin/approvals/:id/reject", adminHandler(async (req, reply, admin) => {
    const b = body<{ reason?: string }>(req);
    return orNotFound(req, reply, await AdminService.decideApproval(humanPrincipal(admin), param(req, "id"), "rejected", b.reason, req.id));
  }));
  app.get("/api/admin/audit", adminHandler(async (req, _reply, admin) => {
    const f = q(req);
    return AdminService.listAudit(humanPrincipal(admin), {
      subject: f.subject,
      action: f.action,
      actor: f.actor,
      actorType: f.actorType,
      result: f.result,
      requestId: f.requestId,
      page: page(req),
    });
  }));

  // Data API plans, keys, and usage quotas
  app.get("/api/admin/data-api", adminHandler(async (_req, _reply, admin) => AdminService.dataApiOverview(humanPrincipal(admin))));
  app.post("/api/admin/data-api/keys", adminHandler(async (req, reply, admin) => {
    const b = body<{ actorLabel: string; orgName?: string; planSlug: string; ttlDays?: number; reason?: string }>(req);
    const created = await AdminService.createDataApiKey(humanPrincipal(admin), b, req.id);
    return reply.code(201).send(created);
  }));
  app.patch("/api/admin/data-api/keys/:tokenId", adminHandler(async (req, reply, admin) => {
    const tokenId = Number(param(req, "tokenId"));
    if (!Number.isInteger(tokenId) || tokenId <= 0) {
      return sendProblem(req, reply, { status: 400, code: "validation_error", detail: "Token id must be a positive integer." });
    }
    const b = body<{ planSlug?: string; orgName?: string; enabled?: boolean; reason?: string }>(req);
    return orNotFound(req, reply, await AdminService.updateDataApiKey(humanPrincipal(admin), tokenId, {
      planSlug: b.planSlug,
      orgName: b.orgName,
      enabled: b.enabled,
      reason: String(b.reason ?? "Updated Data API key"),
    }, req.id));
  }));
  app.put("/api/admin/data-api/plans/:slug", adminHandler(async (req, reply, admin) => {
    const b = body<{ name?: string; rate_limit_rpm?: number; monthly_quota?: number; allowed_endpoints?: string[]; reason?: string }>(req);
    return orNotFound(req, reply, await AdminService.updateDataApiPlan(humanPrincipal(admin), param(req, "slug"), {
      name: b.name,
      rate_limit_rpm: b.rate_limit_rpm,
      monthly_quota: b.monthly_quota,
      allowed_endpoints: b.allowed_endpoints,
      reason: String(b.reason ?? "Updated Data API plan"),
    }, req.id));
  }));

  app.get("/api/admin/research-reports", adminHandler(async (_req, _reply, admin) => AdminService.researchReportsOverview(humanPrincipal(admin))));
  app.post("/api/admin/research-reports/:id/publish", adminHandler(async (req, reply, admin) => {
    const b = body<{ reason?: string }>(req);
    const id = Number(param(req, "id"));
    if (!Number.isInteger(id) || id <= 0) return notFound(req, reply);
    return orNotFound(req, reply, await AdminService.publishResearchReport(
      humanPrincipal(admin),
      id,
      String(b.reason ?? "Published research report"),
      { requestId: req.id },
    ));
  }));
  app.post("/api/admin/research-reports/:id/archive", adminHandler(async (req, reply, admin) => {
    const b = body<{ reason?: string }>(req);
    const id = Number(param(req, "id"));
    if (!Number.isInteger(id) || id <= 0) return notFound(req, reply);
    return orNotFound(req, reply, await AdminService.archiveResearchReport(
      humanPrincipal(admin),
      id,
      String(b.reason ?? "Archived research report"),
      req.id,
    ));
  }));
}
