// Topic pages: which articles a topic takes, and their counts.
// Written before the code, from the ways it can go wrong:
// - a company topic takes an article about another company that only mentions it (several subjects,
//   its name nowhere in the title), or drops one about it whose title names it in English, in another
//   case, next to Chinese text, or only by a product (it is the article's only subject);
// - a Latin name matches inside another word ("Metadata" is not Meta); a headline naming a company
//   that is not a subject of the article gets in;
// - a technical-direction topic stops taking its tags;
// - withdrawn or not yet released articles appear in a list or a count;
// - an article or story page names a topic its reports do not belong to;
// - an article page cannot tell which of its tags are a topic's own, so they link to filtered lists;
// - a topic without content has no page, or an unknown slug or a page past the end has one.
import { fact, mediaSource as MEDIA, officialSource as OFFICIAL, report, story, topicTag as T } from "./topic-fixtures.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ENGLISH } from "@aihot/contracts/english";
import { beijingDate, beijingMidnight } from "@aihot/contracts/time";
import type { TopicPageRow } from "@aihot/contracts/site";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { installModules } from "@aihot/backend/modules";
import { leadRowOf } from "@aihot/backend/publication/timeline";
import { TOPICS, loadTopicPage, listTopicSummaries, topicsOfStory } from "@aihot/backend/publication/topics";
import { buildApp } from "../apps/api/src/app.ts";

const app = await buildApp();

before(async () => {
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, next_fetch_at) VALUES
    (${OFFICIAL}, 'Official', 'rss', 'T1', 'editorial', '2100-01-01'),
    (${MEDIA}, 'Media', 'rss', 'T2', 'editorial', '2100-01-01')`;
});
after(async () => {
  await app.close();
  await stopBoss();
  await closeDb();
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const ids = (items: Array<{ id: string }>) => items.map((i) => i.id);
const page = async (slug: string, p = 1) => {
  const data = await loadTopicPage(slug, p, new Date());
  assert.ok(data, `${slug} page ${p}`);
  return data;
};
/** Every article of a topic, over all its pages. */
async function members(slug: string): Promise<string[]> {
  const first = await page(slug);
  const out = ids(first.items);
  for (let p = 2; p <= first.pageCount; p++) out.push(...ids((await page(slug, p)).items));
  return out;
}

test("a company topic takes the articles about it, not the ones that only mention it", async () => {
  const about = await report({ at: hoursAgo(30), title: `ILO 发布新报告 ${T}`, subjects: ["ilo"] });
  const product = await report({ at: hoursAgo(31), title: `Indeed 就业展望上线 ${T}`, subjects: ["indeed"] });
  const english = await report({ at: hoursAgo(32), title: `新报告发布 ${T}`, originalTitle: `ILO launches labour report ${T}`, subjects: ["ilo", "indeed"] });
  const subpoena = await report({ at: hoursAgo(33), title: `BLS 发布月度就业数据 ${T}`, subjects: ["bls", "ilo", "eurostat"] });
  const lowerCase = await report({ at: hoursAgo(34), title: `bls 公布新薪资调查 ${T}`, subjects: ["bls", "ilo"] });
  const pact = await report({ at: hoursAgo(35), title: `多家机构签署就业协议 ${T}`, subjects: ["bls", "ilo", "linkedin"] });
  const metadata = await report({ at: hoursAgo(36), title: `Metadata 标准发布，BLS 参与 ${T}`, subjects: ["indeed", "bls"] });
  const adjacent = await report({ at: hoursAgo(37), title: `发布Indeed的新指数 ${T}`, subjects: ["indeed", "bls"] });
  const headline = await report({ at: hoursAgo(38), title: `ILO 被一篇盘点提到 ${T}`, subjects: ["linkedin"] });
  const hiring = await report({ at: hoursAgo(39), title: `科技公司裁员潮 ${T}`, tags: ["Layoffs"] });

  const ilo = await members("ilo");
  for (const id of [about, english]) assert.ok(ilo.includes(id), "about ILO");
  for (const id of [subpoena, lowerCase, pact, headline, product]) assert.ok(!ilo.includes(id), "only mentions ILO");
  const bls = await members("bls");
  for (const id of [subpoena, lowerCase, metadata]) assert.ok(bls.includes(id), "about BLS");
  for (const id of [english, pact]) assert.ok(!bls.includes(id), "only mentions BLS");
  const indeed = await members("indeed");
  assert.ok(indeed.includes(adjacent), "Indeed next to Chinese text");
  assert.ok(!indeed.includes(metadata), "Metadata is not Indeed");
  assert.ok((await members("hiring-trends")).includes(hiring), "a field topic takes its tag");

  // The article page names the topics it belongs to.
  const topicsOf = async (id: string) => {
    const res = await app.inject({ method: "GET", url: `/api/site/items/${id}` });
    return (JSON.parse(res.body) as { topics: Array<{ slug: string }> }).topics.map((t) => t.slug);
  };
  assert.deepEqual(await topicsOf(about), ["ilo"]);
  assert.deepEqual(await topicsOf(subpoena), ["bls"]);
  assert.deepEqual(await topicsOf(pact), []);
  assert.deepEqual(await topicsOf(hiring), ["hiring-trends"]);
});

test("an article page says which of its tags are a topic's own", async () => {
  const id = await report({ at: hoursAgo(3), title: `ILO 就业趋势报告 ${T}`, subjects: ["ilo", "bls"], tags: ["Layoffs", "Compensation", "ILO", "BLS", "框架"] });
  const res = await app.inject({ method: "GET", url: `/api/site/items/${id}` });
  const body = JSON.parse(res.body) as { tags: string[]; tagTopics: Record<string, string>; topics: Array<{ slug: string }> };
  assert.deepEqual(body.tags, ["模型发布", "Layoffs", "Compensation", "ILO", "BLS", "框架"]);
  assert.deepEqual(body.tagTopics, { Layoffs: "hiring-trends", Compensation: "compensation", ILO: "ilo", BLS: "bls" });
  assert.deepEqual(body.topics.map((t) => t.slug), ["ilo", "hiring-trends", "compensation"]);
});

test("renaming a company topic keeps its old full name usable for search", async () => {
  const id = await report({ at: hoursAgo(2), title: `OECD 就业报告 ${T}`, subjects: ["oecd"], selected: false });
  const res = await app.inject({ method: "GET", url: `/api/site/pool?q=${encodeURIComponent("OECD")}` });
  assert.equal(res.statusCode, 200);
  assert.ok(ids(JSON.parse(res.body).items).includes(id), "company name search finds subject-tagged reports");
});

test("a story page names the topics of its reports", async () => {
  const launch = await story(`就业趋势 V2 发布 ${T}`);
  await report({ source: OFFICIAL, at: hoursAgo(26), title: `就业趋势 V2 发布 ${T}`, tags: ["Layoffs"], fact: await fact(launch.id, "发布 V2") });
  assert.deepEqual(await topicsOfStory(launch.id), [{ slug: "hiring-trends", name: "Hiring Trends" }]);
});

test("withdrawn articles stay out of lists and counts", async () => {
  const kept = await report({ at: hoursAgo(5), title: `Eurostat 发布新数据 ${T}`, subjects: ["eurostat"] });
  const withdrawn = await report({ at: hoursAgo(4), title: `Eurostat 撤回的消息 ${T}`, subjects: ["eurostat"] });
  await sql`UPDATE publications SET visibility = 'withdrawn' WHERE article_id = ${withdrawn}`;

  const data = await page("eurostat");
  assert.deepEqual(ids(data.items), [kept]);
  assert.equal(data.topic.total, 1);
  const summary = (await listTopicSummaries()).topics.find((t) => t.slug === "eurostat")!;
  assert.equal(summary.latest?.title, `Eurostat 发布新数据 ${T}`, "the index shows the newest public article");
});

// A page past the end once had content: as a topic's pages shrink, its address leads to the last page, for
// now only (307), since the page comes back as the topic grows; a permanent redirect would outlive it.
test("every topic has a page; unknown topics have none, and a page past the end leads to the last one", async () => {
  const empty = await page("remote-work");
  assert.equal(empty.topic.indexable, false, "a topic without content is not indexed");
  assert.deepEqual(empty.items, []);
  assert.equal(await loadTopicPage("not-a-topic", 1, new Date()), null);
  assert.equal(await loadTopicPage("remote-work", 2, new Date()), null);
  for (const base of ["/api/site", ...(ENGLISH ? ["/api/site/en"] : [])]) {
    const past = await app.inject({ method: "GET", url: `${base}/topics/remote-work?page=2` });
    assert.equal(past.statusCode, 307, "for now, not for good");
    assert.equal(past.headers.location, `${base}/topics/remote-work?page=1`);
    assert.deepEqual(JSON.parse(past.body), { mergedInto: "1" });
    assert.equal((await app.inject({ method: "GET", url: `${base}/topics/not-a-topic?page=2` })).statusCode, 404);
  }
  const index = await app.inject({ method: "GET", url: "/api/site/topics" });
  const body = JSON.parse(index.body) as { groups: Array<{ key: string }>; topics: Array<{ slug: string }> };
  assert.deepEqual(body.groups.map((g) => g.key), ["company", "field", "genre"]);
  assert.deepEqual(body.topics.map((t) => t.slug).sort(), TOPICS.map((t) => t.slug).sort(), "the index lists every topic");
});

// Failure cases: an event's facts of one day each taking a row on a topic page; its lead or counts other than
// home's when the topic keeps the whole row; a fact outside the topic listed under the topic's, or leading
// its row; the owner's own article folded away; totals and pages still counting reports rather than rows.
test("a topic page shows an event's day as one row, led and counted as home leads and counts it", async () => {
  const own = `${OFFICIAL}-own`;
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, next_fetch_at) VALUES (${own}, 'Own', 'rss', 'T2', 'editorial', '2100-01-01')`;
  installModules([{ name: "test-presentation", independentSelectedSources: [own] }]);
  try {
    // 10:00 Beijing three days ago and the hours after it: one Beijing day.
    const base = beijingMidnight(beijingDate(new Date(Date.now() - 3 * 86_400_000))).getTime() + 10 * 3600_000;
    const at = (h: number) => new Date(base + h * 3600_000);
    const oecd = (title: string) => ({ title: `${title} ${T}`, subjects: ["oecd"] });
    // An event the topic keeps whole: the launch (two sources), its listing, and the owner's article on the launch.
    const whole = await story(`OECD Report ${T}`);
    const launch = await fact(whole.id, "launch"), listing = await fact(whole.id, "listing");
    const released = await report({ ...oecd("OECD 发布就业报告"), source: OFFICIAL, at: at(0), fact: launch });
    const covered = await report({ ...oecd("OECD 就业报告上线"), at: at(1), fact: launch });
    const listed = await report({ ...oecd("OECD 报告上架第三方平台"), at: at(2), fact: listing });
    const reviewed = await report({ ...oecd("实测 OECD 报告"), source: own, at: at(3), fact: launch });
    // An event the topic keeps part of: home leads that day with a fact outside the topic.
    const partial = await story(`BLS ${T}`);
    const big = await fact(partial.id, "bls"), small = await fact(partial.id, "oecd");
    const bls = await report({ title: `BLS 发布新版数据 ${T}`, subjects: ["bls"], source: OFFICIAL, at: at(4), fact: big });
    await report({ title: `BLS 数据上线 ${T}`, subjects: ["bls"], at: at(5), fact: big });
    const joined = await report({ ...oecd("OECD 引用 BLS 数据"), at: at(6), fact: small });
    // Reports of other days, one row each: 21 seats in 20 rows, one page as rows (two as seats were).
    for (let i = 1; i <= 17; i++) await report({ ...oecd(`OECD 动态 ${i}`), at: at(-24 * i) });

    const first = await page("oecd");
    const rows = new Map<string, TopicPageRow>();
    for (let p = 1; p <= first.pageCount; p++) {
      const data = p === 1 ? first : await page("oecd", p);
      data.items.forEach((it, i) => rows.set(it.id, data.rows![i]!));
    }
    const now = new Date();
    const home = (await leadRowOf(released, launch, now))!;
    assert.deepEqual(rows.get(released)?.developments?.map((d) => d.id), [listed], "the listing under the launch");
    assert.deepEqual(rows.get(released)?.group, home.group, "home's counts and members");
    assert.deepEqual(rows.get(released)?.developments, home.developments);
    assert.ok(!rows.has(listed) && !rows.has(covered), "neither a development nor a report its fact's seat does not hold takes a row");
    assert.ok(rows.has(reviewed) && !rows.get(reviewed)?.developments, "the owner's own article keeps a row of its own");
    assert.ok(!rows.has(bls), "a fact outside the topic takes no row");
    assert.equal(rows.get(joined)?.developments, undefined, "nor sits under the topic's fact");
    assert.ok(Date.parse(rows.get(joined)!.anchorAt) >= at(6).getTime(), "placed by the topic's fact, not the earlier one outside it");
    assert.deepEqual((await leadRowOf(bls, big, now))?.developments?.map((d) => d.id), [joined], "home leads that day with the other fact");
    assert.equal(rows.size, 20);
    assert.equal(first.topic.total, 20, "the total counts rows");
    assert.equal(first.pageCount, 1, "pages count rows");
    assert.equal(await loadTopicPage("oecd", 2, new Date()), null);
  } finally { installModules([]); }
});
