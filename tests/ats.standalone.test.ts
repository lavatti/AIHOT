import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  atsPostingsToCandidates,
  buildAtsFeedUrl,
  isValidBoardSlug,
  parseAtsJson,
} from "../packages/backend/src/sources/ats.ts";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

test("ats: validates board slugs and builds canonical public URLs", () => {
  assert.equal(isValidBoardSlug("acme-corp"), true);
  assert.equal(isValidBoardSlug("acme.io_1"), true);
  assert.equal(isValidBoardSlug("../etc"), false);
  assert.equal(isValidBoardSlug("acme/evil"), false);
  assert.equal(isValidBoardSlug(""), false);

  assert.equal(
    buildAtsFeedUrl("greenhouse", "acme"),
    "https://boards-api.greenhouse.io/v1/boards/acme/jobs",
  );
  assert.equal(
    buildAtsFeedUrl("lever", "globex"),
    "https://api.lever.co/v0/postings/globex?mode=json",
  );
  assert.equal(
    buildAtsFeedUrl("ashby", "initech"),
    "https://api.ashbyhq.com/posting-api/job-board/initech",
  );
  assert.throws(() => buildAtsFeedUrl("greenhouse", "acme/../bad"));
});

test("ats: parses Greenhouse fixture, deduplicates, and detects remote", () => {
  const res = parseAtsJson(fixture("ats-greenhouse-sample.json"), {
    provider: "greenhouse",
    board: "acme",
  });
  assert.equal(res.totalSeen, 3);
  assert.equal(res.duplicatesRemoved, 1);
  assert.equal(res.postings.length, 2);
  assert.equal(res.postings[0]!.externalId, "greenhouse:acme:4401920");
  assert.equal(res.postings[0]!.remote, true);
  assert.equal(res.postings[0]!.department, "Engineering");
  assert.equal(res.postings[1]!.remote, false);
  assert.equal(res.postings[1]!.department, "People");
});

test("ats: parses Lever fixture with numeric epoch ms timestamps", () => {
  const res = parseAtsJson(fixture("ats-lever-sample.json"), {
    provider: "lever",
    board: "globex",
  });
  assert.equal(res.postings.length, 2);
  assert.equal(res.postings[0]!.remote, false);
  assert.equal(res.postings[0]!.employmentType, "Full-time");
  assert.ok(res.postings[0]!.publishedAt instanceof Date);
  assert.equal(res.postings[1]!.remote, true);
  assert.equal(res.postings[1]!.department, "People");
});

test("ats: parses Ashby fixture and converts postings to Candidates", () => {
  const res = parseAtsJson(fixture("ats-ashby-sample.json"), {
    provider: "ashby",
    board: "initech",
  });
  assert.equal(res.postings.length, 2);
  const candidates = atsPostingsToCandidates(res.postings);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0]!.identityKey, "ashby:initech:ash-101");
  assert.deepEqual(candidates[0]!.categories, ["hiring", "ashby"]);
  assert.deepEqual(candidates[1]!.categories, ["hiring", "ashby", "remote"]);
  assert.match(candidates[0]!.excerpt ?? "", /Research · San Francisco, CA · FullTime/);
});

test("ats: enforces maxBytes cap and drops credentialed/unsafe URLs", () => {
  assert.throws(() =>
    parseAtsJson(fixture("ats-greenhouse-sample.json"), {
      provider: "greenhouse",
      board: "acme",
      maxBytes: 64,
    }),
  );
  const res = parseAtsJson(
    {
      jobs: [
        { id: 1, title: "Bad scheme", absolute_url: "javascript:alert(1)" },
        { id: 2, title: "With creds", absolute_url: "https://user:pass@example.com/job/2" },
        { id: 3, title: "Valid job", absolute_url: "https://boards.greenhouse.io/acme/jobs/3" },
      ],
    },
    { provider: "greenhouse", board: "acme" },
  );
  assert.equal(res.postings.length, 1);
  assert.equal(res.postings[0]!.title, "Valid job");
});
