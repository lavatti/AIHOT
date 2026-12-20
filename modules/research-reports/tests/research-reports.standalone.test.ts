import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCitationsFromEvidence,
  buildDeterministicReport,
  computeInputsHash,
  validateGroundedCitations,
  type EvidenceCountryItem,
  type EvidenceIndexItem,
  type EvidencePublicationItem,
} from "../backend/synthesize.ts";

const sampleIndices: EvidenceIndexItem[] = [
  { slug: "hiring-momentum", name: "Hiring Momentum Index", value: 64.5, delta_7d: 3.2, sample_size: 42 },
];
const sampleCountries: EvidenceCountryItem[] = [
  { code: "US", name_en: "United States", name_zh: "美国", article_count: 18, avg_score: 76.4 },
];
const samplePubs: EvidencePublicationItem[] = [
  {
    id: "101",
    title_en: "Tech hiring stabilizes in Q4",
    title_zh: "第四季度科技行业招聘趋稳",
    summary_en: "Senior engineering openings rose 4.2% month-over-month.",
    summary_zh: "高级工程岗位环比增长 4.2%。",
    source_name: "Reuters",
    url: "https://example.com/reuters-101",
    score: 82,
    timeline_at: "2026-12-18T10:00:00Z",
  },
];

describe("research-reports standalone synthesis", () => {
  it("computes deterministic inputs_hash regardless of array order", () => {
    const h1 = computeInputsHash("2026-12-14", "2026-12-20", sampleIndices, sampleCountries, samplePubs);
    const h2 = computeInputsHash("2026-12-14", "2026-12-20", [...sampleIndices], [...sampleCountries], [...samplePubs]);
    assert.equal(h1, h2);
    assert.equal(h1.length, 64);
  });

  it("builds grounded deterministic report with LinkedIn posts and valid citations", () => {
    const citations = buildCitationsFromEvidence(sampleIndices, sampleCountries, samplePubs);
    const inputsHash = computeInputsHash("2026-12-14", "2026-12-20", sampleIndices, sampleCountries, samplePubs);
    const report = buildDeterministicReport({
      periodStart: "2026-12-14",
      periodEnd: "2026-12-20",
      indices: sampleIndices,
      countries: sampleCountries,
      publications: samplePubs,
      citations,
      inputsHash,
    });
    const validKeys = new Set(citations.map((c) => c.citation_key));
    assert.equal(validateGroundedCitations(report.body_en, validKeys).valid, true);
    assert.equal(validateGroundedCitations(report.body_zh, validKeys).valid, true);
    assert.ok(report.linkedin_post_en.includes("Labour Market Pulse"));
    assert.ok(report.linkedin_post_en.includes("#LabourMarket"));
  });

  it("rejects hallucinated citation keys and uncited takeaways", () => {
    const validKeys = new Set(["C1"]);
    const bad = validateGroundedCitations(
      {
        kpis: [],
        key_takeaways: [
          { text: "Uncited claim without brackets.", citation_keys: [] },
          { text: "Fake citation [C99].", citation_keys: ["C99"] },
        ],
        sections: [],
        methodology: "m",
        limitations: "l",
      },
      validKeys,
    );
    assert.equal(bad.valid, false);
    assert.deepEqual(bad.unknownKeys, ["C99"]);
    assert.deepEqual(bad.uncitedTakeaways, [0]);
  });
});
