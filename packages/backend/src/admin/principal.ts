// Additive Principal & RBAC/Scope enforcement separating Human operators from AI-Agent tokens.
import { AGENT_ALLOWED_SCOPES, type AdminScope, type Principal } from "@aihot/contracts/admin";
import { actorOf, type AdminPrincipal } from "./auth.ts";

export class UnauthorizedError extends Error {
  statusCode = 401;
  code = "unauthorized";
}

export class ForbiddenError extends Error {
  statusCode = 403;
  code = "forbidden";
}

export class ValidationError extends Error {
  statusCode = 422;
  code = "validation_error";
}

export class ApprovalRequiredError extends Error {
  statusCode = 428;
  code = "approval_required";
  approvalId?: string;
  constructor(message: string, approvalId?: string) {
    super(message);
    this.approvalId = approvalId;
  }
}

const AGENT_SCOPE_SET = new Set<string>(AGENT_ALLOWED_SCOPES);

/** Builds a human Principal from the existing single-admin cookie session (100% backward compatible). */
export function humanPrincipal(admin: AdminPrincipal): Principal {
  return {
    actor: actorOf(admin),
    actorType: "human",
    role: "super_admin",
    scopes: ["*"],
    tenantScope: null,
  };
}

/** Builds an agent Principal from a verified `service_tokens` row; strips any non-agent L0/L3 scopes. */
export function agentPrincipal(row: {
  id: number;
  actor_label: string;
  role: string;
  scopes: string[];
  tenant_scope: string | null;
  token_prefix: string;
}): Principal {
  return {
    actor: `mcp:${row.actor_label}:${row.token_prefix}`,
    actorType: "agent",
    role: row.role,
    scopes: row.scopes.filter((s) => AGENT_SCOPE_SET.has(s)),
    tenantScope: row.tenant_scope,
    tokenId: row.id,
  };
}

export function hasScope(principal: Principal, scope: AdminScope): boolean {
  if (principal.actorType === "human" && principal.scopes.includes("*")) return true;
  return principal.scopes.includes(scope);
}

export function assertScope(principal: Principal, scope: AdminScope): void {
  if (!hasScope(principal, scope)) {
    throw new ForbiddenError(`Missing required scope: ${scope}`);
  }
}

export function assertHuman(principal: Principal, action = "this operation"): void {
  if (principal.actorType !== "human") {
    throw new ForbiddenError(`Human operator required for ${action} (L0/L3 restricted for AI agents).`);
  }
}
