// Bootstrap & emergency CLI for Admin service_tokens (`npm run admin:token -- create ...` / `revoke`).
import { parseArgs } from "node:util";
import { createServiceToken, listServiceTokens, revokeServiceToken } from "@aihot/backend/admin/tokens";
import { closeDb } from "@aihot/backend/db";

const CLI_HUMAN = {
  actor: "cli:owner",
  actorType: "human" as const,
  role: "super_admin",
  scopes: ["*"],
  tenantScope: null,
};

async function main() {
  const [cmd] = process.argv.slice(2);
  if (cmd === "create") {
    const { values } = parseArgs({
      args: process.argv.slice(3),
      options: {
        label: { type: "string" },
        scopes: { type: "string" },
        ttl: { type: "string", default: "30" },
        reason: { type: "string", default: "CLI bootstrap" },
      },
    });
    if (!values.label || !values.scopes) {
      throw new Error("Usage: admin-token.ts create --label <name> --scopes <comma-list> [--ttl <days>]");
    }
    const created = await createServiceToken({
      actorLabel: values.label,
      scopes: values.scopes.split(","),
      ttlDays: Number(values.ttl),
      reason: values.reason,
    }, CLI_HUMAN);
    console.log(JSON.stringify(created, null, 2));
  } else if (cmd === "list") {
    console.log(JSON.stringify(await listServiceTokens(), null, 2));
  } else if (cmd === "revoke") {
    const { values } = parseArgs({
      args: process.argv.slice(3),
      options: { id: { type: "string" }, reason: { type: "string", default: "CLI emergency revoke" } },
    });
    if (!values.id) throw new Error("Usage: admin-token.ts revoke --id <token_id>");
    console.log(JSON.stringify(await revokeServiceToken(Number(values.id), CLI_HUMAN, values.reason), null, 2));
  } else {
    throw new Error("Unknown command. Use: create | list | revoke");
  }
}

main().finally(() => closeDb());
