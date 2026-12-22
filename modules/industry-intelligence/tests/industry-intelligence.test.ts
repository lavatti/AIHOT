import "../../../tests/setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import {
  getIndustryDossier,
  INDUSTRY_SEED,
  listIndustriesSummary,
  syncIndustryArticleTags,
} from "../backend/industries.ts";

after(async () => {
  await closeDb();
});

test("industry-intelligence: seeds sectors, tags public non-suppressed articles, and serves dossier", async () => {
  const sourceId = "test-ind-src";
  const pubVis = "test-ind-vis-1";
  const pubSup = "test-ind-sup-1";

  await sql`
    INSERT INTO sources (id, name, kind, tier)
    VALUES (${sourceId}, 'Test Industry Source', 'rss', 'T1')
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
  `;
  await sql`
    INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
    VALUES (${pubVis}, ${sourceId}, ${pubVis}, 'https://example.com/ind-vis', 'Major bank raises fintech hiring', now(), now())
    ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title
  `;
  await sql`
    INSERT INTO publications (
      article_id, visibility, eligible, selected, title, original_title, summary,
      score, source_id, channel, url, discovered_at, timeline_at, sort_at, suppress_original
    )
    VALUES (
      ${pubVis}, 'public', true, true, 'Bank fintech hiring', 'Major bank raises fintech hiring', 'Hiring expands',
      85, ${sourceId}, 'news', 'https://example.com/ind-vis', now(), now(), now(), false
    )
    ON CONFLICT (article_id) DO UPDATE SET suppress_original = false
  `;
  await sql`
    INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
    VALUES (${pubSup}, ${sourceId}, ${pubSup}, 'https://example.com/ind-sup', 'Suppressed fintech story', now(), now())
    ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title
  `;
  await sql`
    INSERT INTO publications (
      article_id, visibility, eligible, selected, title, original_title, summary,
      score, source_id, channel, url, discovered_at, timeline_at, sort_at, suppress_original
    )
    VALUES (
      ${pubSup}, 'public', true, true, 'Suppressed fintech', 'Suppressed fintech story', 'Hidden',
      90, ${sourceId}, 'news', 'https://example.com/ind-sup', now(), now(), now(), true
    )
    ON CONFLICT (article_id) DO UPDATE SET suppress_original = true
  `;

  try {
    await syncIndustryArticleTags(50);
    const summary = await listIndustriesSummary();
    assert.equal(summary.industries.length, INDUSTRY_SEED.length);

    const finance = await getIndustryDossier("finance");
    assert.ok(finance);
    assert.ok(finance.articles.some((a) => a.id === pubVis));
    assert.equal(finance.articles.some((a) => a.id === pubSup), false);
  } finally {
    await sql`DELETE FROM industry_article_tags WHERE article_id IN (${pubVis}, ${pubSup})`;
    await sql`DELETE FROM publications WHERE article_id IN (${pubVis}, ${pubSup})`;
    await sql`DELETE FROM articles WHERE id IN (${pubVis}, ${pubSup})`;
    await sql`DELETE FROM sources WHERE id = ${sourceId}`;
  }
});
