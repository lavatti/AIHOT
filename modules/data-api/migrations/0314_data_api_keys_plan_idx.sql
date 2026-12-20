CREATE INDEX CONCURRENTLY IF NOT EXISTS data_api_keys_plan_idx
  ON data_api_keys (plan_slug);
