CREATE TABLE IF NOT EXISTS config_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  config_set_id uuid NOT NULL REFERENCES config_sets(id) ON DELETE CASCADE,
  version_num integer NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'validated', 'published', 'archived')),
  payload jsonb NOT NULL,
  validation_report jsonb,
  created_by text NOT NULL,
  approved_by text,
  approval_id text REFERENCES admin_approvals(id),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (config_set_id, version_num)
);
