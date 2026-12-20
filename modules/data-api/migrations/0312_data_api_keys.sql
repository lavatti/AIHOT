CREATE TABLE IF NOT EXISTS data_api_keys (
  token_id bigint PRIMARY KEY REFERENCES service_tokens(id) ON DELETE CASCADE,
  plan_slug text NOT NULL REFERENCES data_api_plans(slug),
  org_name text NOT NULL DEFAULT '',
  webhook_url text,
  enabled boolean NOT NULL DEFAULT true,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
