CREATE TABLE IF NOT EXISTS user_reader_state (
  user_sub TEXT PRIMARY KEY,
  starred_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  read_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
