CREATE TABLE IF NOT EXISTS admin_approvals (
  id text PRIMARY KEY,
  requester_actor text NOT NULL,
  requester_type text NOT NULL,
  action text NOT NULL,
  subject text NOT NULL,
  target_ids text[] NOT NULL DEFAULT '{}',
  params_hash text NOT NULL,
  diff jsonb NOT NULL DEFAULT '[]'::jsonb,
  impact_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending_human',
  reason text,
  approved_by text,
  approved_at timestamptz,
  rejected_reason text,
  used_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
