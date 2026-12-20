CREATE INDEX CONCURRENTLY IF NOT EXISTS research_reports_status_published_idx
  ON research_reports (status, published_at DESC, id DESC);
