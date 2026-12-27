import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  isAllowedSitemapContentType,
  parseSitemapXml,
  sitemapEntriesToCandidates,
  SitemapParseError,
  validateSitemapFetchUrl,
} from "../packages/backend/src/sources/sitemap.ts";

const FIXTURES = path.join(process.cwd(), "tests/fixtures");

test("sitemap: parses urlset + news:news, deduplicates tracking aliases, and blocks SSRF/unsafe URLs", () => {
  const xml = fs.readFileSync(path.join(FIXTURES, "sitemap-news.xml"), "utf8");
  const res = parseSitemapXml(xml, "https://example.org/sitemap.xml", {
    includePatterns: [/\/newsroom\//],
  });

  assert.equal(res.kind, "urlset");
  assert.equal(res.entries.length, 1);
  assert.equal(res.skippedUnsafe, 3); // 127.0.0.1, javascript:, 169.254.169.254
  assert.equal(res.skippedFiltered, 1); // /careers/roles/123
  assert.match(res.contentSha256, /^[0-9a-f]{64}$/);

  const entry = res.entries[0]!;
  assert.equal(entry.title, "EU Pay Transparency Directive Readiness Report");
  assert.equal(entry.publisherName, "Example Labour Press");
  assert.deepEqual(entry.keywords, ["compensation", "policy", "EU"]);
  assert.equal(entry.priority, 0.8);
  assert.equal(entry.publishedAt?.toISOString(), "2026-12-20T10:00:00.000Z");

  const candidates = sitemapEntriesToCandidates(res.entries);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]!.bodyStatus, "pending");
  assert.equal((candidates[0]!.raw as Record<string, unknown>)?.discovery, "sitemap");
});

test("sitemap: blocks IPv4-mapped IPv6, unspecified, trailing-dot localhost, and multicast SSRF bypasses", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>http://[::ffff:127.0.0.1]/secret</loc></url>
  <url><loc>http://[::ffff:169.254.169.254]/meta</loc></url>
  <url><loc>http://[::]/zero</loc></url>
  <url><loc>http://localhost./dot</loc></url>
  <url><loc>http://0.1.2.3/zero-net</loc></url>
  <url><loc>http://[fe81::1]/link-local</loc></url>
  <url><loc>http://[ff02::1]/multicast</loc></url>
  <url><loc>https://user:pass@example.org/creds</loc></url>
  <url><loc>https://example.org/ok?a=1&#38;b=2</loc></url>
</urlset>`;
  const res = parseSitemapXml(xml, "https://example.org/sitemap.xml");
  assert.equal(res.skippedUnsafe, 8);
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0]!.url, "https://example.org/ok?a=1&b=2");
});

test("sitemap: rejects DOCTYPE/ENTITY XML expansion and preserves richer metadata on dedup", () => {
  const entityXml = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol">]><urlset><url><loc>https://example.org/&lol;</loc></url></urlset>`;
  assert.throws(() => parseSitemapXml(entityXml, "https://example.org"), SitemapParseError);

  const dupXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
  <url>
    <loc>https://example.org/post</loc>
    <lastmod>2026-12-20T12:00:00Z</lastmod>
    <news:news>
      <news:publication_date>not-a-date</news:publication_date>
      <news:title>Original Title</news:title>
    </news:news>
  </url>
  <url>
    <loc>https://example.org/post?utm_source=x</loc>
    <lastmod>2026-12-21</lastmod>
  </url>
</urlset>`;
  const res = parseSitemapXml(dupXml, "https://example.org/sitemap.xml");
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0]!.title, "Original Title");
  assert.equal(res.entries[0]!.lastmod, "2026-12-21");
  assert.ok(res.entries[0]!.publishedAt);
});

test("sitemap: parses sitemapindex, deduplicates child URLs, and blocks localhost", () => {
  const xml = fs.readFileSync(path.join(FIXTURES, "sitemap-index.xml"), "utf8");
  const res = parseSitemapXml(xml, "https://example.org/sitemap-index.xml");
  assert.equal(res.kind, "sitemapindex");
  assert.deepEqual(res.childSitemaps, [
    "https://example.org/sitemap-news-2026.xml",
    "https://example.org/sitemap-press-2026.xml",
  ]);
  assert.equal(res.skippedUnsafe, 1);
});

test("sitemap: rejects malformed XML, unsupported roots, oversized payloads, and credentialed fetch URLs", async () => {
  assert.throws(() => parseSitemapXml("", "https://example.org"), SitemapParseError);
  assert.throws(() => parseSitemapXml("<urlset><url></urlset>", "https://example.org"), SitemapParseError);
  assert.throws(() => parseSitemapXml("<html><body>hi</body></html>", "https://example.org"), SitemapParseError);
  assert.throws(
    () => parseSitemapXml("<urlset></urlset>", "https://example.org", { maxBytes: 5 }),
    SitemapParseError,
  );
  await assert.rejects(() => validateSitemapFetchUrl("https://user:pass@example.org/sitemap.xml"), SitemapParseError);
});

test("sitemap: validates MIME types", () => {
  assert.equal(isAllowedSitemapContentType("application/xml; charset=utf-8"), true);
  assert.equal(isAllowedSitemapContentType("text/xml"), true);
  assert.equal(isAllowedSitemapContentType("text/plain"), true);
  assert.equal(isAllowedSitemapContentType(null), true);
  assert.equal(isAllowedSitemapContentType("text/html"), false);
  assert.equal(isAllowedSitemapContentType("application/pdf"), false);
});
