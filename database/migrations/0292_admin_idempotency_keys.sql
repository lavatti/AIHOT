CREATE TABLE IF NOT EXISTS admin_idempotency_keys (
  actor text NOT NULL,
  action text NOT NULL,
  idempotency_key text NOT NULL,
  params_hash text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (actor, action, idempotency_key)
);
