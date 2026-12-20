CREATE TABLE IF NOT EXISTS config_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  industry_slug text NOT NULL,
  active_version_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
