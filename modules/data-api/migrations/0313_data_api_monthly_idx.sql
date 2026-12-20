CREATE INDEX CONCURRENTLY IF NOT EXISTS data_api_usage_daily_token_day_idx
  ON data_api_usage_daily (token_id, day);
