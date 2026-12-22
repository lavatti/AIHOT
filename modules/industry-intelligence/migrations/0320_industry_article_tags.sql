CREATE TABLE IF NOT EXISTS industry_article_tags (
  article_id text NOT NULL,
  industry_slug text NOT NULL REFERENCES industries(slug) ON DELETE CASCADE,
  confidence numeric(4,3) NOT NULL DEFAULT 0.800,
  extracted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (article_id, industry_slug)
);
