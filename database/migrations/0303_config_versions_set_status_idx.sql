CREATE INDEX CONCURRENTLY IF NOT EXISTS config_versions_set_status_idx
  ON config_versions (config_set_id, status, version_num DESC);
