import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { checkAvailableUpdate, checkUpstreamUpdate, parseGithubRepo, resetUpdateCheckCache, resolveUpstreamBaseSha } from "../apps/web/app/lib/update-check.server.ts";

beforeEach(() => {
  resetUpdateCheckCache();
});

test("parseGithubRepo extracts owner/repo from GitHub URLs and slugs", () => {
  assert.equal(parseGithubRepo("https://github.com/lavatti/AIHOT"), "lavatti/AIHOT");
  assert.equal(parseGithubRepo("https://github.com/lavatti/AIHOT.git"), "lavatti/AIHOT");
  assert.equal(parseGithubRepo("lavatti/AIHOT"), "lavatti/AIHOT");
  assert.equal(parseGithubRepo(null), null);
});

test("checkAvailableUpdate returns null for unknown SHA and 'latest' for matching remote SHA", async () => {
  assert.equal(await checkAvailableUpdate("unknown", { enabled: true, repo: "lavatti/AIHOT" }), null);

  const same = await checkAvailableUpdate("1c5ac40", {
    enabled: true,
    repo: "lavatti/AIHOT",
    branch: "test-server",
    fetchImpl: async () => new Response("1c5ac40f60f7a108d3f8e7fdef6880a3ff7dfb55", { status: 200 }),
  });
  assert.deepEqual(same, { status: "latest", sha: "1c5ac40" });
});

test("checkAvailableUpdate returns update metadata when remote SHA differs and caches result", async () => {
  let calls = 0;
  const fakeFetch: typeof fetch = async () => {
    calls++;
    return new Response("abcdef1234567890abcdef1234567890abcdef12", { status: 200 });
  };

  const first = await checkAvailableUpdate("1c5ac40", {
    enabled: true,
    repo: "lavatti/AIHOT",
    branch: "test-server",
    now: 1_000_000,
    fetchImpl: fakeFetch,
  });
  assert.deepEqual(first, {
    status: "update-available",
    sha: "abcdef1",
    url: "https://github.com/lavatti/AIHOT/commit/abcdef1234567890abcdef1234567890abcdef12",
  });

  const second = await checkAvailableUpdate("1c5ac40", {
    enabled: true,
    repo: "lavatti/AIHOT",
    branch: "test-server",
    now: 1_005_000,
    fetchImpl: fakeFetch,
  });
  assert.deepEqual(second, first);
  assert.equal(calls, 1);
});

test("checkAvailableUpdate reads AIHOT_UPDATE_REPO when SITE.github is null", async () => {
  const prevRepo = process.env.AIHOT_UPDATE_REPO;
  const prevBranch = process.env.AIHOT_UPDATE_BRANCH;
  process.env.AIHOT_UPDATE_REPO = "lavatti/AIHOT";
  process.env.AIHOT_UPDATE_BRANCH = "test-server";
  try {
    const update = await checkAvailableUpdate("1c5ac40", {
      now: 2_000_000,
      fetchImpl: async () => new Response("9999999abcdef", { status: 200 }),
    });
    assert.deepEqual(update, {
      status: "update-available",
      sha: "9999999",
      url: "https://github.com/lavatti/AIHOT/commit/9999999abcdef",
    });
  } finally {
    if (prevRepo === undefined) delete process.env.AIHOT_UPDATE_REPO;
    else process.env.AIHOT_UPDATE_REPO = prevRepo;
    if (prevBranch === undefined) delete process.env.AIHOT_UPDATE_BRANCH;
    else process.env.AIHOT_UPDATE_BRANCH = prevBranch;
  }
});

test("resolveUpstreamBaseSha reads .aihot-upstream-base and checkUpstreamUpdate detects latest vs new upstream commits", async () => {
  const base = resolveUpstreamBaseSha();
  assert.ok(base && /^[0-9a-f]{7,40}$/.test(base), "expected valid SHA in .aihot-upstream-base");

  resetUpdateCheckCache();
  let calls = 0;
  const same = await checkUpstreamUpdate({
    baseSha: "dd225a9",
    repo: "KKKKhazix/AIHOT",
    branch: "main",
    enabled: true,
    now: 3_000_000,
    fetchImpl: async () => {
      calls++;
      return new Response("dd225a97ad00a3d687c8f1fce740428504f5a562\n", { status: 200 });
    },
  });
  assert.deepEqual(same, { status: "latest", sha: "dd225a9" });
  assert.equal(calls, 1);

  const cachedSame = await checkUpstreamUpdate({
    baseSha: "dd225a9",
    repo: "KKKKhazix/AIHOT",
    branch: "main",
    enabled: true,
    now: 3_100_000,
    fetchImpl: async () => {
      calls++;
      return new Response("fffffff0000000", { status: 200 });
    },
  });
  assert.deepEqual(cachedSame, { status: "latest", sha: "dd225a9" });
  assert.equal(calls, 1);

  resetUpdateCheckCache();
  const ahead = await checkUpstreamUpdate({
    baseSha: "dd225a9",
    repo: "KKKKhazix/AIHOT",
    branch: "main",
    enabled: true,
    now: 4_000_000,
    fetchImpl: async () => new Response("abcdef1234567890", { status: 200 }),
  });
  assert.deepEqual(ahead, {
    status: "update-available",
    sha: "abcdef1",
    url: "https://github.com/KKKKhazix/AIHOT/commit/abcdef1234567890",
  });
});

test("checkAvailableUpdate sends GITHUB_TOKEN when set and degrades cleanly on private repo 404/401", async () => {
  const prevToken = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = "ghp_test_token_123";
  try {
    let authHeader: string | null = null;
    const authed = await checkAvailableUpdate("1c5ac40", {
      enabled: true,
      repo: "artanovskaya/LabourLens",
      branch: "main",
      now: 5_000_000,
      fetchImpl: async (_url, init) => {
        authHeader = new Headers(init?.headers).get("authorization");
        return new Response("2222222abcdef", { status: 200 });
      },
    });
    assert.equal(authHeader, "Bearer ghp_test_token_123");
    assert.deepEqual(authed, {
      status: "update-available",
      sha: "2222222",
      url: "https://github.com/artanovskaya/LabourLens/commit/2222222abcdef",
    });

    resetUpdateCheckCache();
    let calls = 0;
    const notFound = await checkAvailableUpdate("1c5ac40", {
      enabled: true,
      repo: "artanovskaya/LabourLens",
      branch: "main",
      now: 6_000_000,
      fetchImpl: async () => {
        calls++;
        return new Response("Not Found", { status: 404 });
      },
    });
    assert.equal(notFound, null);
    // Cached null avoids repeated requests within TTL
    const cachedNotFound = await checkAvailableUpdate("1c5ac40", {
      enabled: true,
      repo: "artanovskaya/LabourLens",
      branch: "main",
      now: 6_005_000,
      fetchImpl: async () => {
        calls++;
        return new Response("2222222abcdef", { status: 200 });
      },
    });
    assert.equal(cachedNotFound, null);
    assert.equal(calls, 1);

    resetUpdateCheckCache();
    const unauthorized = await checkAvailableUpdate("1c5ac40", {
      enabled: true,
      repo: "artanovskaya/LabourLens",
      branch: "main",
      now: 7_000_000,
      fetchImpl: async () => new Response("Bad credentials", { status: 401 }),
    });
    assert.equal(unauthorized, null);
  } finally {
    if (prevToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = prevToken;
  }
});
