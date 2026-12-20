CREATE TABLE IF NOT EXISTS research_report_citations (
  id bigserial PRIMARY KEY,
  report_id bigint NOT NULL REFERENCES research_reports(id) ON DELETE CASCADE,
  citation_key text NOT NULL,
  source_type text NOT NULL,
  source_ref text NOT NULL,
  title text NOT NULL,
  source_name text NOT NULL,
  url text,
  published_at timestamptz,
  excerpt text,
  UNIQUE (report_id, citation_key)
);
