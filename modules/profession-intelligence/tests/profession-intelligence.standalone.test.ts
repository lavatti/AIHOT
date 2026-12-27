import assert from "node:assert/strict";
import test from "node:test";
import { matchProfessions, PROFESSIONS } from "../backend/professions.ts";

test("profession-intelligence: seeds 24 unique O*NET-SOC 2019 occupations", () => {
  assert.equal(PROFESSIONS.length, 24);
  const codes = new Set(PROFESSIONS.map((p) => p.socCode));
  assert.equal(codes.size, 24);
});

test("profession-intelligence: matches roles accurately", () => {
  assert.ok(matchProfessions("Hiring Senior Software Engineer for AI platform").includes("software-developer"));
  assert.ok(matchProfessions("HR Manager faces new pay transparency directive").includes("hr-manager"));
  assert.ok(matchProfessions("Hospital raises wages for registered nurses").includes("registered-nurse"));
});
