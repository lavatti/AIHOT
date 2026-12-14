CREATE INDEX CONCURRENTLY IF NOT EXISTS service_tokens_prefix_idx ON service_tokens (token_prefix) WHERE revoked_at IS NULL;
