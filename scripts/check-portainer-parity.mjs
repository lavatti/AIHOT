#!/usr/bin/env node
// Verifies that the workspace Portainer docker-compose.yml (if present outside git) wires all required
// non-secret runtime environment variables. Never reads or prints secret values.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const portainerCompose = path.resolve(process.cwd(), "../Portainer/docker-compose.yml");
if (!existsSync(portainerCompose)) {
  console.log("check-portainer-parity: ../Portainer/docker-compose.yml not present (skipping)");
  process.exit(0);
}

const composeText = readFileSync(portainerCompose, "utf8");
const requiredKeys = [
  "SITE_URL",
  "SITE_DOMAIN",
  "TRUST_PROXY",
  "SEED_SOURCES",
  "MCP_ALLOWED_HOSTS",
  "ADMIN_MCP_ENABLED",
  "ADMIN_MCP_ALLOWED_CIDRS",
  "AUDIT_HASH_CHAIN_ENABLED",
  "COLLECT_ENABLED",
  "MODEL_CALLS_ENABLED",
];

const missing = requiredKeys.filter((k) => !new RegExp(`\\b${k}:`).test(composeText));
if (missing.length > 0) {
  console.error(`Portainer/docker-compose.yml is missing required env mappings: ${missing.join(", ")}`);
  process.exit(1);
}

console.log(`check-portainer-parity: PASS (${requiredKeys.length} runtime keys verified in ../Portainer/docker-compose.yml)`);
