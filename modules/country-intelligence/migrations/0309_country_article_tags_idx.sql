CREATE INDEX CONCURRENTLY IF NOT EXISTS country_article_tags_country_idx
  ON country_article_tags (country_code, extracted_at DESC);
