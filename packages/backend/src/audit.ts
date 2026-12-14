// Manual & AI-agent audit trail: every change and denied security attempt is recorded.
import { createHash } from "node:crypto";
import type { ActorType, AdminAudit, AdminAuditEntry, BeforeJson } from "@aihot/contracts/admin";
import { config } from "./config.ts";
import { sql, type Db } from "./db.ts";

export class Conflict extends Error {
  code = "conflict";
}

const SECRET_KEY_RE = /(?:token|secret|password|passwd|api_?key|webhook|authorization|cookie|credential|private_key)/i;
const SECRET_VALUE_RE = /\b(?:aihot_adm_[0-9a-f]{8}\.[0-9a-f]{16,}|Bearer\s+[A-Za-z0-9._-]{12,})\b/gi;

/** Masks sensitive fields and token patterns before storing snapshots in audit_log or returning diagnostics. */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === "string") return value.replace(SECRET_VALUE_RE, "[REDACTED]");
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_RE.test(k) && v !== null && v !== undefined && v !== "" ? "[REDACTED]" : redactSecrets(v, depth + 1);
    }
    return out;
  }
  return value;
}

export type AuditResult = "success" | "rejected" | "conflict" | "failed";

export interface AuditOpts {
  requestId?: string;
  db?: Db;
  actorType?: ActorType | "system";
  result?: AuditResult;
  approvalRef?: string | null;
}

function computeEntryHash(prevHash: string | null, row: {
  actor: string;
  actorType: string;
  action: string;
  subject: string | null;
  reason: string | null;
  result: string;
  approvalRef: string | null;
  requestId: string | null;
}): string {
  return createHash("sha256")
    .update(JSON.stringify([prevHash ?? "", row.actor, row.actorType, row.action, row.subject, row.reason, row.result, row.approvalRef, row.requestId]))
    .digest("hex");
}

/** Every manual or agent change: who, when, what, why. With `db`, the row commits (or fails closed) with the caller's transaction. */
export async function audit(
  actor: string,
  action: string,
  subject: string | null,
  reason: string | null,
  before: unknown,
  after: unknown,
  opts: AuditOpts = {},
) {
  const db = opts.db ?? sql;
  const actorType = opts.actorType ?? "human";
  const result = opts.result ?? "success";
  const approvalRef = opts.approvalRef ?? null;
  const requestId = opts.requestId ?? null;
  const safeBefore = before === null || before === undefined ? null : db.json(redactSecrets(before) as never);
  const safeAfter = after === null || after === undefined ? null : db.json(redactSecrets(after) as never);

  let prevHash: string | null = null;
  let entryHash: string | null = null;
  if (config.auditHashChainEnabled) {
    const [last] = await db<Array<{ entry_hash: string | null }>>`SELECT entry_hash FROM audit_log ORDER BY id DESC LIMIT 1`;
    prevHash = last?.entry_hash ?? null;
    entryHash = computeEntryHash(prevHash, { actor, actorType, action, subject, reason, result, approvalRef, requestId });
  }

  await db`
    INSERT INTO audit_log (actor, actor_type, action, subject, reason, before, after, request_id, result, approval_ref, prev_hash, entry_hash)
    VALUES (${actor}, ${actorType}, ${action}, ${subject}, ${reason}, ${safeBefore}, ${safeAfter}, ${requestId}, ${result}, ${approvalRef}, ${prevHash}, ${entryHash})
  `;
}

/** Records a denied security or policy attempt without throwing over the caller's error response. */
export async function auditRejected(
  actor: string,
  actorType: ActorType | "system",
  action: string,
  subject: string | null,
  reason: string,
  detail?: unknown,
  requestId?: string,
) {
  try {
    await audit(actor, action, subject, reason.slice(0, 300), null, detail ?? null, {
      actorType,
      result: "rejected",
      requestId,
    });
  } catch {
    // Rejection logging must not mask the primary 401/403/409/428 response.
  }
}

/** The latest manual changes of one subject (`source:<id>`, `content:<id>`), newest first. */
export async function auditHistory(subject: string, limit = 20): Promise<BeforeJson<AdminAuditEntry>[]> {
  return sql<BeforeJson<AdminAuditEntry>[]>`
    SELECT created_at, actor, actor_type, action, reason, before, after, result, approval_ref
    FROM audit_log WHERE subject = ${subject} ORDER BY created_at DESC LIMIT ${limit}`;
}

export interface AuditListFilter {
  subject?: string;
  action?: string;
  actor?: string;
  actorType?: string;
  result?: string;
  requestId?: string;
  page: number;
}

/** The admin's audit page: every change, filtered by subject, action prefix, actor, actor_type, result, or request_id. */
export async function listAudit(f: AuditListFilter): Promise<BeforeJson<AdminAudit>> {
  const rows = await sql<BeforeJson<AdminAudit["rows"][number]>[]>`
    SELECT id, created_at, actor, actor_type, action, subject, reason, before, after, result, approval_ref
    FROM audit_log
    WHERE (${f.subject ?? null}::text IS NULL OR subject = ${f.subject ?? null})
      AND (${f.action ?? null}::text IS NULL OR action LIKE ${`${f.action ?? ""}%`})
      AND (${f.actor ?? null}::text IS NULL OR actor = ${f.actor ?? null})
      AND (${f.actorType ?? null}::text IS NULL OR actor_type = ${f.actorType ?? null})
      AND (${f.result ?? null}::text IS NULL OR result = ${f.result ?? null})
      AND (${f.requestId ?? null}::text IS NULL OR request_id = ${f.requestId ?? null})
    ORDER BY created_at DESC, id DESC LIMIT 100 OFFSET ${(f.page - 1) * 100}`;
  return { page: f.page, rows };
}
