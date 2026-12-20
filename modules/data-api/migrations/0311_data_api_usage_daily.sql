CREATE TABLE IF NOT EXISTS data_api_usage_daily (
  token_id integer NOT NULL,
  day date NOT NULL DEFAULT CURRENT_DATE,
  endpoint text NOT NULL,
  request_count bigint NOT NULL DEFAULT 0,
  error_count bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (token_id, day, endpoint)
);
