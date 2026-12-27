CREATE TABLE IF NOT EXISTS stat_series (
  id text PRIMARY KEY,
  agency text NOT NULL,
  dataset_id text NOT NULL,
  region text,
  label text NOT NULL,
  unit text NOT NULL,
  frequency text NOT NULL DEFAULT 'M',
  source_url text NOT NULL,
  license text NOT NULL,
  attribution text,
  dimensions jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
