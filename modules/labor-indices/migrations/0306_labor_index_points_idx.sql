CREATE INDEX CONCURRENTLY IF NOT EXISTS labor_index_points_slug_day_idx
  ON labor_index_points (index_slug, period_date DESC);
