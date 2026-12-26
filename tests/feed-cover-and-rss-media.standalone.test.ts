import "./setup.ts";
import assert from "node:assert/strict";
import http from "node:http";
import { after, test } from "node:test";
import { config } from "@aihot/backend/config";
import { toFeedItemSummary, type ItemRow } from "@aihot/backend/publication/items";
import { fetchRss } from "@aihot/backend/sources/rss";

function baseRow(overrides: Partial<ItemRow> = {}): ItemRow {
  const now = new Date("2026-11-01T10:00:00.000Z");
  return {
    id: "art-1",
    title: "Test Article",
    original_title: null,
    summary: "Summary text",
    reason: null,
    category: "ai-models",
    tags: [],
    score: 80,
    selected: true,
    channel: "news",
    url: "https://example.com/post",
    published_at: now,
    discovered_at: now,
    timeline_at: now,
    seat: true,
    visibility: "public",
    body_mode: "full",
    suppress_original: false,
    stripped_images: [],
    indexable: true,
    fact_id: null,
    source_id: "src-1",
    source_name: "Example Source",
    source_mode: "editorial",
    x_post: null,
    x_article: null,
    author: null,
    language: "en",
    story_public_id: null,
    story_title: null,
    zh_text: null,
    quoted_zh: null,
    ...overrides,
  };
}

test("toFeedItemSummary omits cover and source.iconUrl when absent (backward compatibility)", () => {
  const summary = toFeedItemSummary(baseRow());
  assert.equal("cover" in summary, false);
  assert.equal("iconUrl" in summary.source, false);
});

test("toFeedItemSummary maps proxied source.iconUrl and cover from media or cover", () => {
  const withMedia = toFeedItemSummary(
    baseRow({
      source_icon_url: "https://cdn.example.com/icon.png",
      media: [
        { kind: "image", url: "https://cdn.example.com/tiny.png", width: 32, height: 32 },
        { kind: "image", url: "https://cdn.example.com/lead.jpg", width: 800, height: 450, alt: "Lead photo" },
      ],
      cover: { url: "https://cdn.example.com/og.jpg", alt: "OG cover" },
    }),
  );
  assert.ok(withMedia.source.iconUrl?.startsWith("/api/img-proxy?"));
  assert.ok(withMedia.source.iconUrl?.includes("mode=avatar"));
  assert.ok(withMedia.cover?.src.startsWith("/api/img-proxy?"));
  assert.ok(withMedia.cover?.src.includes("mode=card"));
  assert.ok(withMedia.cover?.src.includes(encodeURIComponent("https://cdn.example.com/lead.jpg")));
  assert.equal(withMedia.cover?.alt, "Lead photo");

  const withOgCover = toFeedItemSummary(
    baseRow({
      cover: { url: "https://cdn.example.com/og.jpg", alt: "OG cover" },
    }),
  );
  assert.ok(withOgCover.cover?.src.startsWith("/api/img-proxy?"));
  assert.ok(withOgCover.cover?.src.includes(encodeURIComponent("https://cdn.example.com/og.jpg")));
  assert.equal(withOgCover.cover?.alt, "OG cover");
});

test("toFeedItemSummary respects stripped_images, summary-only body_mode, suppress_original, and x channel", () => {
  const stripped = toFeedItemSummary(
    baseRow({
      cover: { url: "https://cdn.example.com/og.jpg" },
      stripped_images: ["https://cdn.example.com/og.jpg"],
    }),
  );
  assert.equal(stripped.cover, undefined);

  const summaryOnly = toFeedItemSummary(
    baseRow({
      body_mode: "summary",
      cover: { url: "https://cdn.example.com/og.jpg" },
    }),
  );
  assert.equal(summaryOnly.cover, undefined);

  const suppressed = toFeedItemSummary(
    baseRow({
      suppress_original: true,
      cover: { url: "https://cdn.example.com/og.jpg" },
    }),
  );
  assert.equal(suppressed.cover, undefined);

  const xItem = toFeedItemSummary(
    baseRow({
      channel: "x",
      cover: { url: "https://cdn.example.com/og.jpg" },
    }),
  );
  assert.equal(xItem.cover, undefined);
});

const rssServer = http.createServer((req, res) => {
  if (req.url === "/rss") {
    res.setHeader("content-type", "application/rss+xml");
    res.end(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Feed</title>
    <item>
      <title>RSS Media Item</title>
      <link>https://example.org/rss-1</link>
      <enclosure url="https://cdn.example.org/enc.jpg" type="image/jpeg" />
      <media:content url="https://cdn.example.org/enc.jpg" medium="image" width="1200" height="630" />
      <media:group>
        <media:content url="https://cdn.example.org/hero.webp" type="image/webp" width="900" height="500" />
        <media:thumbnail url="https://cdn.example.org/thumb.png" width="320" height="180" />
      </media:group>
      <media:content url="https://cdn.example.org/clip.mp4" medium="video" type="video/mp4" />
    </item>
  </channel>
</rss>`);
    return;
  }
  res.setHeader("content-type", "application/atom+xml");
  res.end(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <id>urn:test:atom</id>
  <title>Atom</title>
  <updated>2026-11-01T00:00:00Z</updated>
  <entry>
    <id>urn:test:atom:1</id>
    <title>Atom Media Entry</title>
    <updated>2026-11-01T00:00:00Z</updated>
    <link rel="alternate" href="https://example.org/atom-1" />
    <link rel="enclosure" type="image/png" href="https://cdn.example.org/atom-enc.png" />
    <media:thumbnail url="/relative-thumb.jpg" width="400" height="300" />
  </entry>
</feed>`);
});

await new Promise<void>((resolve) => rssServer.listen(0, "127.0.0.1", resolve));
const previousPrivateFetch = config.allowPrivateNetworkFetch;
config.allowPrivateNetworkFetch = true;
after(async () => {
  config.allowPrivateNetworkFetch = previousPrivateFetch;
  await new Promise<void>((resolve) => rssServer.close(() => resolve()));
});

test("fetchRss extracts deduplicated enclosure, media:content, media:group, and media:thumbnail images", async () => {
  const port = (rssServer.address() as { port: number }).port;
  const rss = await fetchRss({ config: { feedUrl: `http://127.0.0.1:${port}/rss` }, participation_mode: "editorial" } as never);
  assert.equal(rss.candidates.length, 1);
  assert.deepEqual(
    rss.candidates[0]!.media?.map((m) => m.url),
    [
      "https://cdn.example.org/enc.jpg",
      "https://cdn.example.org/hero.webp",
      "https://cdn.example.org/thumb.png",
    ],
  );
  assert.equal(rss.candidates[0]!.media?.[1]?.width, 900);
  assert.equal(rss.candidates[0]!.media?.[2]?.height, 180);

  const atom = await fetchRss({ config: { feedUrl: `http://127.0.0.1:${port}/atom` }, participation_mode: "editorial" } as never);
  assert.equal(atom.candidates.length, 1);
  assert.deepEqual(
    atom.candidates[0]!.media?.map((m) => m.url),
    [
      "https://cdn.example.org/atom-enc.png",
      "https://example.org/relative-thumb.jpg",
    ],
  );
});
