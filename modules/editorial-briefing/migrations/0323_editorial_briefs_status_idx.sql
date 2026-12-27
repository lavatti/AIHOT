CREATE INDEX CONCURRENTLY IF NOT EXISTS editorial_briefs_status_updated_idx
  ON editorial_briefs (status, updated_at DESC);
