#!/usr/bin/env node
// Fetches upstream/main and classifies unmerged commits by protected-path risk (admin, industry/site, migrations, engine).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

const upstreamRemote = process.env.AIHOT_UPSTREAM_REMOTE || "upstream";
const upstreamBranch = process.env.AIHOT_UPSTREAM_BRANCH || "main";
const baseFile = ".aihot-upstream-base";
const baseSha = existsSync(baseFile) ? readFileSync(baseFile, "utf8").trim() : git(["rev-parse", "origin/main"]);

try {
  git(["fetch", upstreamRemote, upstreamBranch, "--quiet"]);
} catch (err) {
  console.error(`Failed to fetch ${upstreamRemote}/${upstreamBranch}:`, err.message);
  process.exit(1);
}

const remoteRef = `${upstreamRemote}/${upstreamBranch}`;
const remoteSha = git(["rev-parse", remoteRef]);
const raw = git(["log", "--format=%H\t%s", `${baseSha}..${remoteRef}`]);
const lines = raw ? raw.split("\n") : [];

const commits = lines.map((line) => {
  const [sha, ...rest] = line.split("\t");
  const subject = rest.join("\t");
  const files = git(["diff-tree", "-m", "--first-parent", "--no-commit-id", "--name-only", "-r", sha]).split("\n").filter(Boolean);
  const risks = new Set();
  for (const f of files) {
    if (
      f.startsWith("apps/web/app/routes/admin/")
      || f.startsWith("apps/web/app/features/admin/")
      || f === "apps/web/app/lib/admin.server.ts"
      || f === "apps/web/app/routes/admin-login.tsx"
      || f === "packages/contracts/src/admin.ts"
      || f.startsWith("packages/backend/src/admin/")
      || f.startsWith("apps/api/src/routes/admin")
    ) {
      risks.add("admin-conflict");
    } else if (f.startsWith("industry/") || f.startsWith("site/")) {
      risks.add("industry-site");
    } else if (f.startsWith("packages/backend/src/db/migrations/")) {
      risks.add("migrations");
    } else {
      risks.add("engine");
    }
  }
  return { sha: sha.slice(0, 7), fullSha: sha, subject, risks: [...risks], files };
});

const decisionsFile = ".aihot-upstream-decisions.json";
const decisions = existsSync(decisionsFile) ? JSON.parse(readFileSync(decisionsFile, "utf8")) : { adopted: [], deferred: [], skipped: [] };

const summary = {
  baseSha: baseSha.slice(0, 7),
  upstreamRef: remoteRef,
  upstreamSha: remoteSha.slice(0, 7),
  aheadCount: commits.length,
  deferredCount: Array.isArray(decisions.deferred) ? decisions.deferred.length : 0,
  deferred: decisions.deferred ?? [],
  byRisk: {
    adminConflict: commits.filter((c) => c.risks.includes("admin-conflict")).length,
    industrySite: commits.filter((c) => c.risks.includes("industry-site")).length,
    migrations: commits.filter((c) => c.risks.includes("migrations")).length,
    engineOnly: commits.filter((c) => c.risks.length === 1 && c.risks[0] === "engine").length,
  },
  commits,
};

if (process.argv.includes("--write")) {
  writeFileSync("_bmad-output/upstream-triage.json", JSON.stringify(summary, null, 2));
}

console.log(JSON.stringify({ ...summary, commits: summary.commits.map(({ sha, subject, risks }) => ({ sha, subject, risks })) }, null, 2));
