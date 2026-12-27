import assert from "node:assert/strict";
import test from "node:test";
import { MAX_READ_IDS, MAX_STARRED_IDS, mergeIdLists, sanitizeIdList } from "../backend/state.ts";

test("personal-intelligence: sanitizeIdList deduplicates, filters invalid IDs, and caps length", () => {
  const out = sanitizeIdList(["abc123", "abc123", "bad id!", "../etc", "xy", "valid_id-99"], MAX_STARRED_IDS);
  assert.deepEqual(out, ["abc123", "valid_id-99"]);

  const many = Array.from({ length: MAX_READ_IDS + 20 }, (_, i) => `art_${i}`);
  assert.equal(sanitizeIdList(many, MAX_READ_IDS).length, MAX_READ_IDS);
});

test("personal-intelligence: mergeIdLists prioritizes incoming IDs and keeps existing unique IDs", () => {
  const merged = mergeIdLists(["old_1", "old_2", "shared"], ["new_1", "shared"], 10);
  assert.deepEqual(merged, ["new_1", "shared", "old_1", "old_2"]);
});
