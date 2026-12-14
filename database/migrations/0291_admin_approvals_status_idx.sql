CREATE INDEX CONCURRENTLY IF NOT EXISTS admin_approvals_status_idx ON admin_approvals (status, created_at DESC);
