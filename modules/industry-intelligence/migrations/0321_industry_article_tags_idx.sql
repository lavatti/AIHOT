CREATE INDEX CONCURRENTLY IF NOT EXISTS industry_article_tags_slug_idx
  ON industry_article_tags (industry_slug, extracted_at DESC);
