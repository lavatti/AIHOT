CREATE TABLE IF NOT EXISTS data_api_plans (
  slug text PRIMARY KEY,
  name text NOT NULL,
  rate_limit_rpm integer NOT NULL DEFAULT 60,
  monthly_quota integer NOT NULL DEFAULT 10000,
  allowed_endpoints text[] NOT NULL DEFAULT '{}'
);
