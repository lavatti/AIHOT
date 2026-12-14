ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS actor_type text NOT NULL DEFAULT 'human';
