CREATE TABLE IF NOT EXISTS industries (
  slug text PRIMARY KEY,
  name text NOT NULL,
  sector_group text NOT NULL,
  description text NOT NULL,
  active_flag boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
