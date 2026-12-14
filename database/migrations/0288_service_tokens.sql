CREATE TABLE IF NOT EXISTS service_tokens (
  id bigserial PRIMARY KEY,
  actor_label text NOT NULL,
  actor_type text NOT NULL DEFAULT 'agent',
  role text NOT NULL DEFAULT 'agent_operator',
  scopes text[] NOT NULL DEFAULT '{}',
  tenant_scope text,
  token_prefix text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_by text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by text,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
