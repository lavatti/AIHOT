CREATE TABLE IF NOT EXISTS editorial_briefs (
  article_id text PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  input_revision integer NOT NULL DEFAULT 1,
  prompt_version text NOT NULL DEFAULT 'v1',
  model text,
  status text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'fallback', 'failed')),
  brief jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
