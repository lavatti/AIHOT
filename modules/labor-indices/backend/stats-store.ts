// Typed statistical time-series store for LabourLens (stat_series & stat_observations).
// Keeps structured macroeconomic / labour-market observations strictly separate from news articles.
import { sql } from "@aihot/backend/db";

export interface StatSeriesInput {
  id: string;
  agency: string;
  datasetId: string;
  region?: string | null;
  label: string;
  unit: string;
  frequency?: string;
  sourceUrl: string;
  license: string;
  attribution?: string | null;
  dimensions?: Record<string, string>;
}

export interface StatObservationInput {
  seriesId: string;
  period: string;
  value: number | null;
  valueText?: string | null;
  dimensions?: Record<string, string>;
  parserVersion: string;
  rawHash?: string | null;
  sourceUrl: string;
  license: string;
  fetchedAt?: string | Date;
}

export interface StatObservationRow {
  series_id: string;
  period: string;
  value: number | null;
  value_text: string | null;
  dimensions: Record<string, string>;
  parser_version: string;
  raw_hash: string | null;
  source_url: string;
  license: string;
  fetched_at: Date;
}

export async function upsertStatSeries(input: StatSeriesInput): Promise<void> {
  await sql`
    INSERT INTO stat_series (id, agency, dataset_id, region, label, unit, frequency, source_url, license, attribution, dimensions, updated_at)
    VALUES (
      ${input.id},
      ${input.agency},
      ${input.datasetId},
      ${input.region ?? null},
      ${input.label},
      ${input.unit},
      ${input.frequency ?? "M"},
      ${input.sourceUrl},
      ${input.license},
      ${input.attribution ?? null},
      ${sql.json(input.dimensions ?? {})},
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      agency = EXCLUDED.agency,
      dataset_id = EXCLUDED.dataset_id,
      region = EXCLUDED.region,
      label = EXCLUDED.label,
      unit = EXCLUDED.unit,
      frequency = EXCLUDED.frequency,
      source_url = EXCLUDED.source_url,
      license = EXCLUDED.license,
      attribution = EXCLUDED.attribution,
      dimensions = EXCLUDED.dimensions,
      updated_at = now()
  `;
}

export async function upsertStatObservations(rows: readonly StatObservationInput[]): Promise<number> {
  if (rows.length === 0) return 0;
  let written = 0;
  await sql.begin(async (tx) => {
    for (const row of rows) {
      const candidateDate = row.fetchedAt ? new Date(row.fetchedAt) : new Date();
      const fetchedAt = Number.isFinite(candidateDate.getTime()) ? candidateDate : new Date();
      await tx`
        INSERT INTO stat_observations (series_id, period, value, value_text, dimensions, parser_version, raw_hash, source_url, license, fetched_at)
        VALUES (
          ${row.seriesId},
          ${row.period},
          ${row.value},
          ${row.valueText ?? null},
          ${tx.json(row.dimensions ?? {})},
          ${row.parserVersion},
          ${row.rawHash ?? null},
          ${row.sourceUrl},
          ${row.license},
          ${fetchedAt}
        )
        ON CONFLICT (series_id, period) DO UPDATE SET
          value = EXCLUDED.value,
          value_text = EXCLUDED.value_text,
          dimensions = EXCLUDED.dimensions,
          parser_version = EXCLUDED.parser_version,
          raw_hash = EXCLUDED.raw_hash,
          source_url = EXCLUDED.source_url,
          license = EXCLUDED.license,
          fetched_at = EXCLUDED.fetched_at
      `;
      written += 1;
    }
  });
  return written;
}

export async function getLatestStatObservation(seriesId: string): Promise<StatObservationRow | null> {
  const [row] = await sql<StatObservationRow[]>`
    SELECT series_id, period, value, value_text, dimensions, parser_version, raw_hash, source_url, license, fetched_at
    FROM stat_observations
    WHERE series_id = ${seriesId}
    ORDER BY period DESC, fetched_at DESC
    LIMIT 1
  `;
  return row ?? null;
}

export async function listStatSeries() {
  return sql<Array<{
    id: string;
    agency: string;
    dataset_id: string;
    region: string | null;
    label: string;
    unit: string;
    frequency: string;
    source_url: string;
    license: string;
    attribution: string | null;
    updated_at: Date;
  }>>`
    SELECT id, agency, dataset_id, region, label, unit, frequency, source_url, license, attribution, updated_at
    FROM stat_series
    ORDER BY agency, id
  `;
}
