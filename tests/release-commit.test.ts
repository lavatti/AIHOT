import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { resolveCommitSha } from "../packages/contracts/src/release.ts";

test("resolveCommitSha prefers AIHOT_COMMIT_SHA env var and falls back to .aihot-commit", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "aihot-commit-"));
  const prev = process.env.AIHOT_COMMIT_SHA;
  try {
    delete process.env.AIHOT_COMMIT_SHA;
    assert.equal(resolveCommitSha(dir), "unknown");

    writeFileSync(path.join(dir, ".aihot-commit"), "9d3fbc6abcdef\n");
    assert.equal(resolveCommitSha(dir), "9d3fbc6abcdef");

    process.env.AIHOT_COMMIT_SHA = "unknown";
    assert.equal(resolveCommitSha(dir), "9d3fbc6abcdef");

    process.env.AIHOT_COMMIT_SHA = "1234567deadbeef";
    assert.equal(resolveCommitSha(dir), "1234567deadbeef");
  } finally {
    if (prev === undefined) delete process.env.AIHOT_COMMIT_SHA;
    else process.env.AIHOT_COMMIT_SHA = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});
