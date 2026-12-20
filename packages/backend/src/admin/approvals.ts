// Canonical L2 approval & idempotency layer: dry_run -> admin_approvals (approval_id) -> human approval -> retry with approval_id.
import { createHash, randomUUID } from "node:crypto";
import type { AdminApproval, AdminApprovalEvidence, AdminApprovalResourceUrl, ApprovalDiffEntry, BeforeJson, Principal } from "@aihot/contracts/admin";
import { audit, auditRejected, Conflict } from "../audit.ts";
import { sql, type Db } from "../db.ts";
import { ApprovalRequiredError, assertHuman, assertScope, ForbiddenError, ValidationError } from "./principal.ts";

const APPROVAL_PENDING_TTL_MS = 24 * 60 * 60_000; // 24 hours for human review
const APPROVAL_EXEC_TTL_MS = 15 * 60_000; // 15 minutes after approval to execute

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

export function computeParamsHash(action: string, subject: string, targetIds: string[], payload: unknown): string {
  return createHash("sha256")
    .update(canonicalJson({ action, subject, targetIds: [...targetIds].sort(), payload }))
    .digest("hex");
}

export interface CreateApprovalInput {
  action: string;
  subject: string;
  targetIds: string[];
  payload: unknown;
  diff: ApprovalDiffEntry[];
  impactSummary: {
    affectedCount: number;
    riskLevel: string;
    warnings: string[];
    resourceUrls?: AdminApprovalResourceUrl[];
    evidence?: AdminApprovalEvidence;
  };
  reason?: string | null;
}

export async function createApprovalRequest(
  principal: Principal,
  input: CreateApprovalInput,
  db: Db = sql,
): Promise<{ approvalId: string; expiresAt: Date }> {
  const approvalId = `apr_${randomUUID().replace(/-/g, "")}`;
  const paramsHash = computeParamsHash(input.action, input.subject, input.targetIds, input.payload);
  const expiresAt = new Date(Date.now() + APPROVAL_PENDING_TTL_MS);

  await db`
    INSERT INTO admin_approvals (id, requester_actor, requester_type, action, subject, target_ids, params_hash, diff, impact_summary, status, reason, expires_at)
    VALUES (
      ${approvalId},
      ${principal.actor},
      ${principal.actorType},
      ${input.action},
      ${input.subject},
      ${input.targetIds},
      ${paramsHash},
      ${db.json(input.diff as never)},
      ${db.json(input.impactSummary as never)},
      'pending_human',
      ${input.reason ?? null},
      ${expiresAt}
    )
  `;

  return { approvalId, expiresAt };
}

export async function decideApproval(
  id: string,
  decision: "approved" | "rejected",
  actor: Principal,
  reason?: string | null,
  requestId?: string,
): Promise<BeforeJson<AdminApproval> | null> {
  if (actor.actorType !== "human") {
    await auditRejected(actor.actor, actor.actorType, "approvals.decide", `approval:${id}`, "Agent attempted human-only approval decision", { decision }, requestId);
    assertHuman(actor, "approving or rejecting L2 operations");
  }
  assertScope(actor, "approvals:decide");

  return sql.begin(async (tx) => {
    const [before] = await tx<BeforeJson<AdminApproval>[]>`SELECT * FROM admin_approvals WHERE id = ${id} FOR UPDATE`;
    if (!before) return null;
    if (before.requester_actor === actor.actor) {
      await auditRejected(actor.actor, actor.actorType, "approvals.decide", `approval:${id}`, "Self-approval forbidden", { decision }, requestId);
      throw new ForbiddenError("Requester cannot approve their own request.");
    }
    if (before.status !== "pending_human") {
      throw new Conflict(`Approval ${id} is already '${before.status}'.`);
    }
    if (new Date(before.expires_at).getTime() <= Date.now()) {
      await tx`UPDATE admin_approvals SET status = 'expired' WHERE id = ${id}`;
      throw new Conflict(`Approval ${id} has expired.`);
    }

    const [after] = await tx<BeforeJson<AdminApproval>[]>`
      UPDATE admin_approvals
      SET status = ${decision},
          approved_by = ${actor.actor},
          approved_at = now(),
          rejected_reason = ${decision === "rejected" ? (reason ?? "Rejected by operator") : null}
      WHERE id = ${id}
      RETURNING *
    `;

    await audit(actor.actor, `approvals.${decision}`, `approval:${id}`, reason ?? null, before, after, {
      db: tx,
      actorType: actor.actorType,
      approvalRef: id,
      requestId,
    });
    return after!;
  });
}

type ApprovalRow = {
  id: string;
  requester_actor: string;
  action: string;
  subject: string;
  target_ids: string[];
  params_hash: string;
  status: string;
  approved_at: Date | null;
  used_at: Date | null;
  expires_at: Date;
};

async function verifyApprovalRow(
  approvalId: string | undefined,
  row: ApprovalRow | undefined,
  principal: Principal,
  expected: { action: string; subject: string; targetIds: string[]; payload: unknown },
  requestId?: string,
): Promise<string> {
  if (!approvalId) {
    throw new ApprovalRequiredError(`L2 operation '${expected.action}' requires dry_run: true and human approval (approval_id).`);
  }
  if (!row) {
    await auditRejected(principal.actor, principal.actorType, expected.action, expected.subject, "Unknown approval_id", { approvalId }, requestId);
    throw new ApprovalRequiredError(`Unknown approval_id: ${approvalId}`);
  }
  if (row.used_at) {
    await auditRejected(principal.actor, principal.actorType, expected.action, expected.subject, "Approval replay rejected", { approvalId }, requestId);
    throw new Conflict(`Approval ${approvalId} has already been used.`);
  }
  if (row.requester_actor !== principal.actor) {
    await auditRejected(principal.actor, principal.actorType, expected.action, expected.subject, "Approval actor mismatch", { approvalId }, requestId);
    throw new ForbiddenError(`Approval ${approvalId} belongs to a different actor.`);
  }
  if (row.status !== "approved") {
    await auditRejected(principal.actor, principal.actorType, expected.action, expected.subject, `Approval status is '${row.status}'`, { approvalId }, requestId);
    throw new ApprovalRequiredError(`Approval ${approvalId} is '${row.status}', not 'approved'.`, approvalId);
  }
  const execDeadline = row.approved_at ? row.approved_at.getTime() + APPROVAL_EXEC_TTL_MS : 0;
  if (row.expires_at.getTime() <= Date.now() || execDeadline <= Date.now()) {
    await auditRejected(principal.actor, principal.actorType, expected.action, expected.subject, "Approval TTL expired", { approvalId }, requestId);
    throw new Conflict(`Approval ${approvalId} execution window has expired.`);
  }

  const expectedHash = computeParamsHash(expected.action, expected.subject, expected.targetIds, expected.payload);
  if (row.action !== expected.action || row.subject !== expected.subject || row.params_hash !== expectedHash) {
    await auditRejected(principal.actor, principal.actorType, expected.action, expected.subject, "Approval params_hash or action mismatch", { approvalId }, requestId);
    throw new ValidationError(`Approval ${approvalId} does not match the presented action or parameters (params_hash mismatch).`);
  }
  return approvalId;
}

/**
 * Read-only pre-flight check for an approved L2 request (used before outbound I/O outside a transaction).
 * Does not lock or consume the approval; callers must still call `consumeApproval` inside their transaction.
 */
export async function validateApproval(
  approvalId: string | undefined,
  principal: Principal,
  expected: { action: string; subject: string; targetIds: string[]; payload: unknown },
  requestId?: string,
): Promise<string> {
  if (!approvalId) {
    throw new ApprovalRequiredError(`L2 operation '${expected.action}' requires dry_run: true and human approval (approval_id).`);
  }
  const [row] = await sql<ApprovalRow[]>`SELECT * FROM admin_approvals WHERE id = ${approvalId}`;
  return verifyApprovalRow(approvalId, row, principal, expected, requestId);
}

/**
 * Verifies and atomically consumes an approved L2 request inside the caller's transaction.
 * Rejects missing, unapproved, expired, replayed, wrong-actor, or parameter-tampered requests.
 */
export async function consumeApproval(
  approvalId: string | undefined,
  principal: Principal,
  expected: { action: string; subject: string; targetIds: string[]; payload: unknown },
  db: Db,
  requestId?: string,
): Promise<string> {
  if (!approvalId) {
    throw new ApprovalRequiredError(`L2 operation '${expected.action}' requires dry_run: true and human approval (approval_id).`);
  }

  const [row] = await db<ApprovalRow[]>`SELECT * FROM admin_approvals WHERE id = ${approvalId} FOR UPDATE`;
  await verifyApprovalRow(approvalId, row, principal, expected, requestId);

  const [consumed] = await db<Array<{ id: string }>>`
    UPDATE admin_approvals SET used_at = now() WHERE id = ${approvalId} AND used_at IS NULL RETURNING id
  `;
  if (!consumed) throw new Conflict(`Approval ${approvalId} has already been used.`);
  return approvalId;
}

/** Read-only check of the idempotency cache so pre-transaction I/O can skip re-execution on replays. */
export async function getIdempotentResponse<T>(
  actor: string,
  action: string,
  idempotencyKey: string | undefined,
  paramsHash: string,
): Promise<{ hit: true; response: T } | { hit: false }> {
  if (!idempotencyKey) return { hit: false };
  const [existing] = await sql<Array<{ params_hash: string; response: T }>>`
    SELECT params_hash, response FROM admin_idempotency_keys
    WHERE actor = ${actor} AND action = ${action} AND idempotency_key = ${idempotencyKey} AND expires_at > now()
  `;
  if (!existing) return { hit: false };
  if (existing.params_hash !== paramsHash) {
    throw new Conflict(`Idempotency key '${idempotencyKey}' already used with different parameters.`);
  }
  return { hit: true, response: existing.response };
}

export async function listApprovals(status?: string): Promise<BeforeJson<AdminApproval>[]> {
  return sql<BeforeJson<AdminApproval>[]>`
    SELECT * FROM admin_approvals
    WHERE (${status ?? null}::text IS NULL OR status = ${status ?? null})
    ORDER BY created_at DESC
    LIMIT 100
  `;
}

async function runAfterCommit<T>(afterCommit: ((result: T) => Promise<void> | void) | undefined, result: T): Promise<void> {
  if (!afterCommit) return;
  try {
    await afterCommit(result);
  } catch (err) {
    console.error("[admin] afterCommit failed:", err);
  }
}

/** Runs an idempotent mutation keyed by (actor, action, idempotency_key) with params_hash verification. */
export async function withIdempotency<T>(
  actor: string,
  action: string,
  idempotencyKey: string | undefined,
  paramsHash: string,
  fn: (db: Db) => Promise<T>,
  options?: { afterCommit?: (result: T) => Promise<void> | void },
): Promise<T> {
  if (!idempotencyKey) {
    const result = (await sql.begin(fn)) as T;
    await runAfterCommit(options?.afterCommit, result);
    return result;
  }

  let executed = false;
  const result = (await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`admin-idem:${actor}:${action}:${idempotencyKey}`}))`;
    const [existing] = await tx<Array<{ params_hash: string; response: T }>>`
      SELECT params_hash, response FROM admin_idempotency_keys
      WHERE actor = ${actor} AND action = ${action} AND idempotency_key = ${idempotencyKey} AND expires_at > now()
    `;
    if (existing) {
      if (existing.params_hash !== paramsHash) {
        throw new Conflict(`Idempotency key '${idempotencyKey}' already used with different parameters.`);
      }
      return existing.response;
    }
    const res = await fn(tx);
    await tx`
      INSERT INTO admin_idempotency_keys (actor, action, idempotency_key, params_hash, response, expires_at)
      VALUES (${actor}, ${action}, ${idempotencyKey}, ${paramsHash}, ${tx.json(res as never)}, now() + interval '24 hours')
      ON CONFLICT (actor, action, idempotency_key) DO UPDATE SET params_hash = EXCLUDED.params_hash, response = EXCLUDED.response, expires_at = EXCLUDED.expires_at
    `;
    executed = true;
    return res;
  })) as T;

  if (executed) await runAfterCommit(options?.afterCommit, result);
  return result;
}
