CREATE TABLE IF NOT EXISTS country_article_tags (
  article_id text NOT NULL,
  country_code text NOT NULL REFERENCES countries(code) ON DELETE CASCADE,
  confidence numeric(4,3) NOT NULL DEFAULT 0.800,
  extracted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (article_id, country_code)
);
