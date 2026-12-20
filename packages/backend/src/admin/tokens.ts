// Service tokens (`service_tokens`) for AI-agent & automation access: CSPRNG, SHA-256 hash-only, TTL, immediate revocation.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  AGENT_ALLOWED_SCOPES,
  type AdminServiceToken,
  type AdminServiceTokenCreated,
  type BeforeJson,
  type Principal,
} from "@aihot/contracts/admin";
import { audit, auditRejected, Conflict } from "../audit.ts";
import { sql } from "../db.ts";
import { agentPrincipal, assertHuman, assertScope, ValidationError } from "./principal.ts";

const TOKEN_FORMAT_RE = /^aihot_adm_([0-9a-f]{8})\.([0-9a-f]{48})$/;
const ALLOWED_SET = new Set<string>(AGENT_ALLOWED_SCOPES);

export function hashServiceToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export interface CreateTokenInput {
  actorLabel: string;
  role?: string;
  scopes: string[];
  tenantScope?: string | null;
  ttlDays?: number;
  reason?: string;
}

/** Issues a new agent service token. Plaintext secret is returned ONCE and never stored. */
export async function createServiceToken(
  input: CreateTokenInput,
  actor: Principal,
  requestId?: string,
): Promise<BeforeJson<AdminServiceTokenCreated>> {
  assertHuman(actor, "service token creation");
  assertScope(actor, "iam:manage");

  const actorLabel = input.actorLabel.trim();
  if (!/^[a-z0-9][a-z0-9_-]{1,48}$/i.test(actorLabel)) {
    throw new ValidationError("actorLabel must be 2-49 alphanumeric, '-' or '_' characters.");
  }
  const scopes = [...new Set(input.scopes.map((s) => s.trim()).filter(Boolean))];
  if (!scopes.length) throw new ValidationError("At least one scope is required.");
  for (const s of scopes) {
    if (!ALLOWED_SET.has(s)) {
      throw new ValidationError(`Scope '${s}' cannot be granted to a service token (L0/L3 restricted).`);
    }
  }
  const ttlDays = Math.min(Math.max(Math.trunc(input.ttlDays ?? 30), 1), 365);
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
  const prefix = randomBytes(4).toString("hex");
  const secret = randomBytes(24).toString("hex");
  const plaintextToken = `aihot_adm_${prefix}.${secret}`;
  const tokenHash = hashServiceToken(plaintextToken);
  const role = input.role?.trim() || "agent_operator";

  const token = await sql.begin(async (tx) => {
    const [row] = await tx<BeforeJson<AdminServiceToken>[]>`
      INSERT INTO service_tokens (actor_label, actor_type, role, scopes, tenant_scope, token_prefix, token_hash, created_by, expires_at)
      VALUES (${actorLabel}, 'agent', ${role}, ${scopes}, ${input.tenantScope ?? null}, ${prefix}, ${tokenHash}, ${actor.actor}, ${expiresAt})
      RETURNING id, actor_label, actor_type, role, scopes, tenant_scope, token_prefix, created_by, expires_at, revoked_at, revoked_by, last_used_at, created_at
    `;
    await audit(actor.actor, "iam.token_create", `token:${row!.id}`, input.reason ?? "Issue service token", null, {
      id: row!.id,
      actor_label: actorLabel,
      role,
      scopes,
      token_prefix: prefix,
      expires_at: expiresAt.toISOString(),
    }, { db: tx, actorType: actor.actorType, requestId });
    return row!;
  });

  return { token, plaintextToken };
}

/** Verifies a Bearer token directly against PostgreSQL (immediate revocation without restart). */
export async function verifyServiceToken(raw: string | undefined, requestId?: string): Promise<Principal | null> {
  if (!raw) return null;
  const trimmed = raw.trim();
  const m = TOKEN_FORMAT_RE.exec(trimmed);
  if (!m) {
    await auditRejected("mcp:unknown", "agent", "iam.token_verify", null, "Malformed service token format", undefined, requestId);
    return null;
  }
  const prefix = m[1]!;
  const presentedHash = Buffer.from(hashServiceToken(trimmed), "hex");

  const rows = await sql<Array<{
    id: number;
    actor_label: string;
    role: string;
    scopes: string[];
    tenant_scope: string | null;
    token_prefix: string;
    token_hash: string;
    expires_at: Date;
    revoked_at: Date | null;
  }>>`
    SELECT id, actor_label, role, scopes, tenant_scope, token_prefix, token_hash, expires_at, revoked_at
    FROM service_tokens
    WHERE token_prefix = ${prefix}
  `;

  for (const row of rows) {
    const storedHash = Buffer.from(row.token_hash, "hex");
    if (storedHash.length === presentedHash.length && timingSafeEqual(storedHash, presentedHash)) {
      if (row.revoked_at || row.expires_at.getTime() <= Date.now()) {
        await auditRejected(
          `mcp:${row.actor_label}:${row.token_prefix}`,
          "agent",
          "iam.token_verify",
          `token:${row.id}`,
          row.revoked_at ? "Token revoked" : "Token expired",
          undefined,
          requestId,
        );
        return null;
      }
      await sql`UPDATE service_tokens SET last_used_at = now() WHERE id = ${row.id}`.catch(() => {});
      return agentPrincipal(row);
    }
  }

  await auditRejected(`mcp:prefix:${prefix}`, "agent", "iam.token_verify", null, "Invalid service token", undefined, requestId);
  return null;
}

export async function listServiceTokens(): Promise<BeforeJson<AdminServiceToken>[]> {
  return sql<BeforeJson<AdminServiceToken>[]>`
    SELECT id, actor_label, actor_type, role, scopes, tenant_scope, token_prefix, created_by, expires_at, revoked_at, revoked_by, last_used_at, created_at
    FROM service_tokens
    ORDER BY created_at DESC, id DESC
  `;
}

export async function revokeServiceToken(
  id: number,
  actor: Principal,
  reason = "Revoked by operator",
  requestId?: string,
): Promise<BeforeJson<AdminServiceToken> | null> {
  assertHuman(actor, "service token revocation");
  assertScope(actor, "iam:manage");

  return sql.begin(async (tx) => {
    const [before] = await tx<BeforeJson<AdminServiceToken>[]>`
      SELECT id, actor_label, actor_type, role, scopes, tenant_scope, token_prefix, created_by, expires_at, revoked_at, revoked_by, last_used_at, created_at
      FROM service_tokens WHERE id = ${id} FOR UPDATE
    `;
    if (!before) return null;
    if (before.revoked_at) return before;
    const [after] = await tx<BeforeJson<AdminServiceToken>[]>`
      UPDATE service_tokens
      SET revoked_at = now(), revoked_by = ${actor.actor}
      WHERE id = ${id}
      RETURNING id, actor_label, actor_type, role, scopes, tenant_scope, token_prefix, created_by, expires_at, revoked_at, revoked_by, last_used_at, created_at
    `;
    await audit(actor.actor, "iam.token_revoke", `token:${id}`, reason, before, after, {
      db: tx,
      actorType: actor.actorType,
      requestId,
    });
    return after!;
  });
}

export async function updateServiceTokenScopes(
  id: number,
  scopes: string[],
  actor: Principal,
  reason = "Updated token scopes",
  requestId?: string,
): Promise<BeforeJson<AdminServiceToken> | null> {
  assertHuman(actor, "service token scope update");
  assertScope(actor, "iam:manage");

  const uniqueScopes = [...new Set(scopes.map((s) => s.trim()).filter(Boolean))];
  if (!uniqueScopes.length) {
    throw new ValidationError("At least one scope is required; revoke the token instead");
  }
  for (const s of uniqueScopes) {
    if (!ALLOWED_SET.has(s)) {
      throw new ValidationError(`Scope '${s}' is forbidden for agent tokens (L0/L3 cannot be granted)`);
    }
  }

  return sql.begin(async (tx) => {
    const [before] = await tx<BeforeJson<AdminServiceToken>[]>`
      SELECT id, actor_label, actor_type, role, scopes, tenant_scope, token_prefix, created_by, expires_at, revoked_at, revoked_by, last_used_at, created_at
      FROM service_tokens WHERE id = ${id} FOR UPDATE
    `;
    if (!before) return null;
    if (before.revoked_at) {
      throw new Conflict("Cannot edit scopes of a revoked token");
    }
    if (new Date(before.expires_at).getTime() <= Date.now()) {
      throw new Conflict("Cannot edit scopes of an expired token");
    }
    const [after] = await tx<BeforeJson<AdminServiceToken>[]>`
      UPDATE service_tokens
      SET scopes = ${uniqueScopes}
      WHERE id = ${id}
      RETURNING id, actor_label, actor_type, role, scopes, tenant_scope, token_prefix, created_by, expires_at, revoked_at, revoked_by, last_used_at, created_at
    `;
    await audit(actor.actor, "iam.token_update_scopes", `token:${id}`, reason, before, after, {
      db: tx,
      actorType: actor.actorType,
      requestId,
    });
    return after!;
  });
}
