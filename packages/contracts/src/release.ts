import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Resolves the build commit SHA from AIHOT_COMMIT_SHA env var, falling back to `.aihot-commit`
 * (written by Dockerfile from `.git/HEAD` during Git-based builds such as Portainer).
 */
export function resolveCommitSha(cwd = process.cwd()): string {
  const env = process.env.AIHOT_COMMIT_SHA?.trim();
  if (env && env !== "unknown") return env;
  const candidates = [
    path.join(cwd, ".aihot-commit"),
    path.resolve(import.meta.dirname, "../../../.aihot-commit"),
  ];
  for (const file of candidates) {
    try {
      if (existsSync(file)) {
        const sha = readFileSync(file, "utf8").trim();
        if (sha && sha !== "unknown") return sha;
      }
    } catch {
      // ignore read errors
    }
  }
  return "unknown";
}
