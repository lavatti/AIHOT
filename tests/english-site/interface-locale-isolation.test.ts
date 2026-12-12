// The interface language (UI Locale) is a browser setting. This file checks what the server can do because of it:
// nothing. Requests carrying interface-language hints get the same answers as plain requests, enqueue no job other
// than the content locale's own on-demand translation, and make no LLM or embeddings call. Real app, real pg-boss
// queue, and HTTP stubs at the provider boundary (counted). Runs in the English-edition process (test:english-site),
// where the English on-demand path is live; on the repository's own site that path is switched off by configuration.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { upsertMaterial } from "@aihot/backend/content/materials";
import { ensureQueue, getBoss, QUEUES, stopBoss } from "@aihot/backend/jobs/queue";
import { registerContentJobs } from "@aihot/backend/jobs/content";
import { ensureEmbeddings } from "@aihot/backend/providers/embeddings";
import { publishArticle } from "@aihot/backend/publication/publish";
import { buildApp } from "../../apps/api/src/app.ts";
import { embeddingsStub, pointModels, stub, tag } from "../setup.ts";

const T = tag();
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 12);
const ROOT = path.resolve(import.meta.dirname, "../..");
const HUMAN = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** Every way an interface-language choice could reach a request: a header, a cookie, a language list, a query. */
const HINTS = {
  headers: { "x-ui-locale": "ru", cookie: "aihot-ui-locale=ru", "accept-language": "ru-RU,ru;q=0.9" },
  query: "?ui=ru",
};

// The model answers each text with a marker; the texts it was sent are kept.
const translated: string[] = [];
const llm = await stub((_hit, req) => {
  const { texts } = JSON.parse(JSON.parse(req.body).messages[1].content) as { texts: Array<{ id: number; zh: string }> };
  for (const x of texts) translated.push(x.zh);
  return { id: "stub", choices: [{ message: { content: JSON.stringify({ t: texts.map((x) => ({ id: x.id, en: `EN ${hash(x.zh)}` })) }) } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } };
});
pointModels(llm.url, ["deepseek-flash"]);
const emb = await embeddingsStub();
const app = await buildApp();

after(async () => {
  await app.close();
  await llm.close();
  await emb.close();
  await stopBoss();
  await closeDb();
});

async function waitForCondition(check: () => Promise<boolean>, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setImmediate(r));
  }
  assert.ok(await check(), "condition was not met before timeout");
}

let n = 0;
async function source(name: string) {
  const id = `ui-iso-${T}-${++n}`;
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, site_fulltext, next_fetch_at)
            VALUES (${id}, ${name}, 'rss', 'T2', 'editorial', false, '2100-01-01')`;
  return id;
}

/** An item nobody selected: a cold English page, the case that can trigger on-demand translation. */
async function coldItem(label: string): Promise<string> {
  const k = ++n;
  const src = await source(`冷门来源${T}`);
  const { articleId } = await upsertMaterial({
    sourceId: src, url: `https://example.com/ui-iso-${T}-${k}`, title: `冷门原文${label}${k}`, language: "zh",
    bodyText: `冷门正文 ${T} ${k}`, bodyStatus: "ok", via: "fetch", publishedAt: new Date(Date.now() - 3_600_000),
  });
  await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,category,tags,title_zh,summary_zh,reason_zh,score,selected)
    VALUES (${articleId},1,'rule','pass','ai-models',ARRAY['模型发布'],${`冷门标题${label}${T}${k}`},${`冷门摘要${label}。`},'落选的内部理由。',65,false)`;
  await publishArticle(articleId, { releasedAt: new Date(Date.now() - 60_000) });
  return String(articleId);
}

/** Enqueued jobs by queue name, across every state (the queue keeps finished rows for its retention). */
async function jobsByName(): Promise<Record<string, number>> {
  const rows = await sql<{ name: string; n: number }[]>`SELECT name, count(*)::int AS n FROM pgboss.job GROUP BY name`;
  return Object.fromEntries(rows.map((r) => [r.name, r.n]));
}
async function demandJobsFor(id: string): Promise<number> {
  const rows = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pgboss.job WHERE name = ${QUEUES.englishDemand} AND data->>'id' = ${id}`;
  return rows[0]!.n;
}
const delta = (before: Record<string, number>, after: Record<string, number>) =>
  Object.fromEntries(Object.keys({ ...before, ...after }).map((k) => [k, (after[k] ?? 0) - (before[k] ?? 0)]).filter(([, d]) => d !== 0));

async function read(url: string, opts: { ua?: string; ip: string; hints?: boolean }) {
  const headers: Record<string, string> = { "user-agent": opts.ua ?? HUMAN, "x-real-ip": opts.ip, ...(opts.hints ? HINTS.headers : {}) };
  const res = await app.inject({ method: "GET", url: opts.hints ? `${url}${HINTS.query}` : url, headers });
  return res;
}

before(async () => {
  await ensureQueue(QUEUES.englishDemand);
});

test("interface-language hints change no answer and enqueue no job for the content locale", async () => {
  const plain = await coldItem("甲");
  const hinted = await coldItem("乙");
  const zhHinted = await coldItem("丙");
  const barrier = await coldItem("己");
  const jobs0 = await jobsByName();
  const llm0 = llm.hits();
  const emb0 = emb.hits();

  const enPlain = await read(`/api/site/en/items/${plain}`, { ip: "203.0.113.41" });
  const enHinted = await read(`/api/site/en/items/${hinted}`, { ip: "203.0.113.42", hints: true });
  assert.equal(enPlain.statusCode, 200);
  assert.equal(enHinted.statusCode, 200);
  await waitForCondition(async () => (await demandJobsFor(plain)) === 1 && (await demandJobsFor(hinted)) === 1);
  assert.equal(await demandJobsFor(plain), 1, "a plain English visit enqueues on-demand translation once");
  assert.equal(await demandJobsFor(hinted), 1, "a visit with interface hints enqueues the same once: the hints do not change the decision");

  const zhPlain = await read(`/api/site/items/${zhHinted}`, { ip: "203.0.113.43" });
  const zhWithHints = await read(`/api/site/items/${zhHinted}`, { ip: "203.0.113.44", hints: true });
  assert.equal(zhPlain.statusCode, 200);
  assert.equal(zhWithHints.body, zhPlain.body, "a Chinese answer does not change with interface hints");

  // Enqueueing is asynchronous: a later English visit is the barrier that shows the Chinese visits had their turn.
  const enBarrier = await read(`/api/site/en/items/${barrier}`, { ip: "203.0.113.48" });
  assert.equal(enBarrier.statusCode, 200);
  await waitForCondition(async () => (await demandJobsFor(barrier)) === 1);
  assert.equal(await demandJobsFor(zhHinted), 0, "the Chinese edition never enqueues English on-demand translation");

  const jobs1 = await jobsByName();
  assert.deepEqual(delta(jobs0, jobs1), { [QUEUES.englishDemand]: 3 }, "only the three English visits enqueue anything; no editorial, translation or other queue");
  assert.equal(llm.hits(), llm0, "no LLM call happens because of reads (the worker has not run)");
  assert.equal(emb.hits(), emb0, "no Embeddings call happens because of reads");
});

test("an unsupported content locale is refused, whatever the interface hints say", async () => {
  const item = await coldItem("丁");
  const jobs0 = await jobsByName();
  const res = await read(`/api/site/ru/items/${item}`, { ip: "203.0.113.45", hints: true });
  assert.equal(res.statusCode, 404, "a Russian interface does not create a Russian content edition");
  assert.deepEqual(delta(jobs0, await jobsByName()), {}, "the refused request enqueues nothing");
});

test("no server code reads the interface language", () => {
  // git grep sees committed files only; the interface-language modules are web code and are excluded by path.
  let found = "";
  try {
    found = execFileSync("git", ["grep", "-l", "-e", "ui-locale", "-e", "aihot-ui-locale", "-e", "UI_LOCALE", "--", "packages/backend", "apps/api", "apps/worker", "modules", "packages/contracts/src/english.ts", "packages/contracts/src/i18n.ts"],
      { cwd: ROOT, encoding: "utf8" });
  } catch (error) {
    if ((error as { status?: number }).status !== 1) throw error;
  }
  assert.equal(found.trim(), "", `server-side files must not reference the interface language:\n${found}`);
});

test("on-demand English translation still runs when a real English visit triggers it", async () => {
  const item = await coldItem("戊");
  const res = await read(`/api/site/en/items/${item}`, { ip: "203.0.113.46", hints: true });
  assert.equal(res.statusCode, 200);
  await waitForCondition(async () => (await demandJobsFor(item)) === 1);

  const boss = await getBoss();
  await registerContentJobs(boss);
  const llm0 = llm.hits();
  await waitForCondition(async () => {
    const rows = await sql<{ state: string }[]>`SELECT state FROM pgboss.job WHERE name = ${QUEUES.englishDemand} AND data->>'id' = ${item}`;
    return rows.some((r) => r.state === "completed");
  }, 60_000);
  assert.ok(llm.hits() > llm0, "the worker made the translation call through the provider boundary");
  assert.ok(translated.some((zh) => zh.includes(`冷门标题戊${T}`)), "the request carried the item's Chinese text");
  const after = await read(`/api/site/en/items/${item}`, { ip: "203.0.113.47" });
  assert.match(after.json().title, /^EN /, "the English page shows the translation the worker stored");
});

test("an Embeddings call goes through the provider boundary and is counted", async () => {
  const emb0 = emb.hits();
  const vectors = await ensureEmbeddings([{ id: `ui-iso-ctl-${T}`, text: "控制文本用于检查嵌入调用" }]);
  assert.ok(vectors.size >= 1, "an embedding came back");
  assert.ok(emb.hits() > emb0, "the Embeddings stub was called");
});
