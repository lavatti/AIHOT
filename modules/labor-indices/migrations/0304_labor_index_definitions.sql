CREATE TABLE IF NOT EXISTS labor_index_definitions (
  slug text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  unit text NOT NULL DEFAULT 'index_0_100',
  methodology text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
