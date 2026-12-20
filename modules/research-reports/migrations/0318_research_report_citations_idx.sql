CREATE INDEX CONCURRENTLY IF NOT EXISTS research_report_citations_report_idx
  ON research_report_citations (report_id, citation_key);
