#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const map = JSON.parse(readFileSync("tests/coverage-map.json", "utf8"));

function getChangedFiles() {
  const tracked = execSync("git diff --name-only origin/test-server...HEAD", { encoding: "utf8" })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const unstaged = execSync("git status --porcelain", { encoding: "utf8" })
    .split("\n")
    .map((line) => line.slice(3).trim())
    .filter(Boolean);
  return [...new Set([...tracked, ...unstaged])];
}

const changed = getChangedFiles();
console.log(`Changed files (${changed.length}):`);
for (const f of changed) console.log(`  - ${f}`);

const matchedAreas = map.areas.filter((area) =>
  changed.some((file) => area.patterns.some((p) => file.startsWith(p) || file.includes(p))),
);

const skippedAreas = map.areas.filter((a) => !matchedAreas.includes(a));

console.log("\nAffected areas:");
if (matchedAreas.length === 0) {
  console.log("  (none matched reliably — running fallback full fast suite)");
} else {
  for (const a of matchedAreas) console.log(`  ✔ ${a.id}: ${a.description}`);
}

if (skippedAreas.length > 0) {
  console.log("\nSkipped areas (no matching changes):");
  for (const a of skippedAreas) console.log(`  - ${a.id}`);
}

const commands = new Set(["npm run typecheck"]);
if (matchedAreas.length === 0) {
  commands.add(map.fallbackCommand);
} else {
  for (const a of matchedAreas) {
    for (const cmd of a.commands ?? []) commands.add(cmd);
  }
}

console.log("\nExecuting:");
for (const cmd of commands) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}
