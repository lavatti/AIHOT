CREATE TABLE IF NOT EXISTS labor_index_points (
  index_slug text NOT NULL REFERENCES labor_index_definitions(slug) ON DELETE CASCADE,
  period_date date NOT NULL,
  value numeric(6,2) NOT NULL,
  delta_7d numeric(6,2) NOT NULL DEFAULT 0,
  sample_size integer NOT NULL DEFAULT 0,
  breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (index_slug, period_date)
);
