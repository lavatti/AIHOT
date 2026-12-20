import assert from "node:assert/strict";
import test from "node:test";
import { computeIndexPointsFromArticles, INDEX_DEFINITIONS } from "../backend/compute.ts";

test("labor-indices: computeIndexPointsFromArticles produces bounded 0-100 scores and 7d deltas", () => {
  const articles = [
    { id: "a1", category: "ai-models", tags: ["Hiring & Layoffs"], score: 80, title: "US job openings rise in Q4 hiring surge", timeline_at: "2026-12-19T10:00:00Z" },
    { id: "a2", category: "ai-models", tags: ["Layoffs"], score: 75, title: "Tech firm announces 2,000 layoffs", timeline_at: "2026-12-19T11:00:00Z" },
    { id: "a3", category: "tip", tags: ["Remote & Hybrid", "RTO"], score: 70, title: "Return to office mandate sparks remote work debate", timeline_at: "2026-12-19T12:00:00Z" },
    { id: "a4", category: "opinion", tags: ["Skills & AI", "Reskilling"], score: 85, title: "AI skills and workforce reskilling accelerate", timeline_at: "2026-12-19T13:00:00Z" },
  ];
  const points = computeIndexPointsFromArticles(articles, "2026-12-20", { "hiring-momentum": 20 });
  assert.equal(points.length, INDEX_DEFINITIONS.length);
  for (const p of points) {
    assert.ok(p.value >= 0 && p.value <= 100, `value out of bounds for ${p.index_slug}: ${p.value}`);
    assert.equal(p.sample_size, 4);
  }
  const hiring = points.find((p) => p.index_slug === "hiring-momentum")!;
  assert.ok(hiring.value > 0);
  assert.equal(hiring.delta_7d, Math.round((hiring.value - 20) * 100) / 100);
});

test("labor-indices: empty article window yields 0 without NaN", () => {
  const points = computeIndexPointsFromArticles([], "2026-12-20");
  assert.equal(points.length, 4);
  for (const p of points) {
    assert.equal(p.value, 0);
    assert.equal(p.sample_size, 0);
  }
});
