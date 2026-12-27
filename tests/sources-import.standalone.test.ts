import assert from "node:assert/strict";
import test from "node:test";
import { parseSourceImport, slugifySourceId } from "@aihot/backend/admin/sources-import";

test("sources-import: parses CSV with country, industry, and long_tail tags", () => {
  const csv = [
    "name,url,country_code,industry_slug,tier,participation_mode",
    "CAPMAS Egypt,https://www.capmas.gov.eg/rss.xml,EG,finance,T2,editorial",
    "Blocked Jina,https://r.jina.ai/https://example.com,US,tech,T2,editorial",
  ].join("\n");

  const { candidates, invalid } = parseSourceImport("csv", csv);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]!.country_code, "EG");
  assert.equal(candidates[0]!.industry_slug, "finance");
  assert.ok(candidates[0]!.tags.includes("country:EG"));
  assert.ok(candidates[0]!.tags.includes("industry:finance"));
  assert.ok(candidates[0]!.tags.includes("tier:long_tail"));
  assert.equal(invalid.length, 1);
  assert.match(invalid[0]!.reason ?? "", /Jina/i);
});

test("sources-import: parses OPML outlines and ignores folders without xmlUrl", () => {
  const opml = `
    <opml version="2.0"><body>
      <outline text="MENA" title="MENA">
        <outline text="Egypt Business" title="Egypt Business" xmlUrl="https://example.eg/feed.xml" category="Finance" />
      </outline>
    </body></opml>
  `;
  const { candidates, invalid } = parseSourceImport("opml", opml);
  assert.equal(invalid.length, 0);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]!.name, "Egypt Business");
  assert.ok(candidates[0]!.tags.includes("industry:finance"));
});

test("sources-import: parses JSON array and rejects bad syntax cleanly", () => {
  const good = JSON.stringify([
    { name: "DE Labour Desk", url: "https://de.example/rss", country_code: "DE", industry_slug: "manufacturing", tier: "T1" },
  ]);
  const res = parseSourceImport("json", good);
  assert.equal(res.invalid.length, 0);
  assert.equal(res.candidates[0]!.tier, "T1");
  assert.equal(res.candidates[0]!.long_tail, false);

  const bad = parseSourceImport("json", "{not-an-array");
  assert.equal(bad.candidates.length, 0);
  assert.equal(bad.invalid.length, 1);
});

test("sources-import: handles UTF-8 BOM, semicolon CSV, and tab-separated TSV", () => {
  const bomSemicolon = "\uFEFFname;url;country_code;industry_slug\nEnterprise Egypt;https://enterprise.press/feed/;EG;finance";
  const r1 = parseSourceImport("csv", bomSemicolon);
  assert.equal(r1.invalid.length, 0);
  assert.equal(r1.candidates.length, 1);
  assert.equal(r1.candidates[0]!.country_code, "EG");

  const tsv = "name\turl\tcountry_code\tindustry_slug\nDW Business\thttps://rss.dw.com/xml/rss-en-bus\tDE\tmanufacturing";
  const r2 = parseSourceImport("csv", tsv);
  assert.equal(r2.invalid.length, 0);
  assert.equal(r2.candidates.length, 1);
  assert.equal(r2.candidates[0]!.country_code, "DE");
});

test("sources-import: slugifySourceId produces valid URL-safe ids", () => {
  assert.match(slugifySourceId("Egypt Today & Business"), /^rss-egypt-today-business$/);
  assert.match(slugifySourceId("AI", "https://www.hiringlab.org/feed/"), /^rss-/);
});
