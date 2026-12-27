CREATE TABLE IF NOT EXISTS stat_observations (
  series_id text NOT NULL REFERENCES stat_series(id) ON DELETE CASCADE,
  period text NOT NULL,
  value double precision,
  value_text text,
  dimensions jsonb NOT NULL DEFAULT '{}'::jsonb,
  parser_version text NOT NULL,
  raw_hash text,
  source_url text NOT NULL,
  license text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (series_id, period)
);
