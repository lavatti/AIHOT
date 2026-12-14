CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_log_result_idx ON audit_log (result, actor_type, created_at DESC);
