// Official public macro-economic labour-market anchors (BLS Public API v1 & Eurostat SDMX-JSON).
// Uses guardedFetch (SSRF/redirect/byte-cap protection) and parseSdmxJson (typed provenance).
// Zero paid keys required; gracefully degrades to stored/null values if upstream endpoints are unreachable.
import { createHash } from "node:crypto";
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import { parseSdmxJson } from "@aihot/backend/sources/sdmx";
import { getLatestStatObservation, upsertStatObservations, upsertStatSeries } from "./stats-store.ts";

export interface MacroAnchorItem {
  id: string;
  region: "US" | "EU";
  label: string;
  source: string;
  sourceUrl: string;
  value: string | null;
  period: string | null;
  unit: string;
  license?: string;
}

export interface ParsedAnchorValue {
  value: number;
  formatted: string;
  period: string;
  rawHash: string;
  parserVersion: string;
  sourceUrl: string;
  license: string;
}

const CACHE_TTL_MS = 6 * 3600_000;
const NEGATIVE_CACHE_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 6_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const BLS_LICENSE = "US Government Public Domain (BLS)";
const EUROSTAT_LICENSE = "CC-BY-4.0 (Eurostat)";
const EUROSTAT_VACANCY_URL =
  "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/jvs_q_nace2?geo=EU27_2020&indic_em=JOBRATE&nace_r2=B-S&s_adj=SA&sizeclas=TOTAL&lastTimePeriod=1";

let cached: { fetchedAt: number; ttlMs: number; anchors: MacroAnchorItem[] } | null = null;

function blsSortablePeriod(year: string, periodCode: string | undefined, periodName: string | undefined): string {
  const cleanYear = year.trim();
  const code = (periodCode ?? "").trim().toUpperCase();
  if (/^M(0[1-9]|1[0-2])$/.test(code)) return `${cleanYear}-${code.slice(1)}`;
  if (code === "M13") return `${cleanYear}-M13`;
  if (/^Q[1-4]$/.test(code)) return `${cleanYear}-${code}`;
  return `${periodName ?? ""} ${cleanYear}`.trim();
}

export function parseBlsSeriesPayload(rawText: string, seriesId: string, sourceUrl: string): ParsedAnchorValue | null {
  try {
    const json = JSON.parse(rawText) as {
      status?: string;
      Results?: { series?: Array<{ data?: Array<{ year?: string; period?: string; periodName?: string; value?: string }> }> };
    };
    const latest = json.Results?.series?.[0]?.data?.[0];
    if (!latest?.value || !latest.year) return null;
    const num = Number(latest.value);
    if (!Number.isFinite(num)) return null;
    return {
      value: num,
      formatted: latest.value,
      period: blsSortablePeriod(latest.year, latest.period, latest.periodName),
      rawHash: createHash("sha256").update(rawText).digest("hex"),
      parserVersion: "bls-public-api-v1",
      sourceUrl,
      license: BLS_LICENSE,
    };
  } catch {
    void seriesId;
    return null;
  }
}

export function parseEurostatVacancyPayload(rawText: string, sourceUrl = EUROSTAT_VACANCY_URL): ParsedAnchorValue | null {
  try {
    const parsed = parseSdmxJson(rawText, {
      provider: "Eurostat",
      datasetId: "jvs_q_nace2",
      sourceUrl,
      licenseId: EUROSTAT_LICENSE,
    });
    const obs = parsed.observations.find((item) => Number.isFinite(item.value));
    if (!obs) return null;
    return {
      value: obs.value,
      formatted: obs.value.toFixed(1),
      period: obs.period || "latest",
      rawHash: obs.provenance.contentSha256,
      parserVersion: parsed.provenance.parserVersion,
      sourceUrl,
      license: EUROSTAT_LICENSE,
    };
  } catch {
    return null;
  }
}

async function fetchBlsSeries(seriesId: string): Promise<ParsedAnchorValue | null> {
  const url = `https://api.bls.gov/publicAPI/v1/timeseries/data/${encodeURIComponent(seriesId)}`;
  try {
    const res = await guardedFetch(url, {
      headers: { accept: "application/json", "user-agent": "LabourLens/1.0" },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: MAX_RESPONSE_BYTES,
      redirectPolicy: "same-origin",
    });
    if (res.status < 200 || res.status >= 300) return null;
    const text = res.body.toString("utf8");
    return parseBlsSeriesPayload(text, seriesId, url);
  } catch {
    return null;
  }
}

async function fetchEurostatVacancyRate(): Promise<ParsedAnchorValue | null> {
  try {
    const res = await guardedFetch(EUROSTAT_VACANCY_URL, {
      headers: { accept: "application/json", "user-agent": "LabourLens/1.0" },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: MAX_RESPONSE_BYTES,
      redirectPolicy: "same-origin",
    });
    if (res.status < 200 || res.status >= 300) return null;
    const text = res.body.toString("utf8");
    return parseEurostatVacancyPayload(text, EUROSTAT_VACANCY_URL);
  } catch {
    return null;
  }
}

async function persistAnchor(
  meta: { id: string; agency: string; datasetId: string; region: "US" | "EU"; label: string; unit: string; frequency: string; sourceUrl: string; license: string },
  parsed: ParsedAnchorValue | null,
): Promise<ParsedAnchorValue | null> {
  if (parsed) {
    try {
      await upsertStatSeries({
        id: meta.id,
        agency: meta.agency,
        datasetId: meta.datasetId,
        region: meta.region,
        label: meta.label,
        unit: meta.unit,
        frequency: meta.frequency,
        sourceUrl: meta.sourceUrl,
        license: meta.license,
      });
      await upsertStatObservations([
        {
          seriesId: meta.id,
          period: parsed.period,
          value: parsed.value,
          valueText: parsed.formatted,
          parserVersion: parsed.parserVersion,
          rawHash: parsed.rawHash,
          sourceUrl: parsed.sourceUrl,
          license: parsed.license,
        },
      ]);
    } catch {
      // Keep API resilient if the migration has not been applied yet.
    }
    return parsed;
  }
  try {
    const stored = await getLatestStatObservation(meta.id);
    if (stored && stored.value !== null) {
      return {
        value: stored.value,
        formatted: stored.value_text ?? String(stored.value),
        period: stored.period,
        rawHash: stored.raw_hash ?? "",
        parserVersion: stored.parser_version,
        sourceUrl: stored.source_url,
        license: stored.license,
      };
    }
  } catch {
    // Graceful null degradation if DB is unavailable.
  }
  return null;
}

export async function getMacroAnchors(): Promise<{ anchors: MacroAnchorItem[]; fetchedAt: string }> {
  if (cached && Date.now() - cached.fetchedAt < cached.ttlMs) {
    return { anchors: cached.anchors, fetchedAt: new Date(cached.fetchedAt).toISOString() };
  }

  const [rawJoltsLevel, rawJoltsRate, rawEuVacancy] = await Promise.all([
    fetchBlsSeries("JTS000000000000000JOL"),
    fetchBlsSeries("JTS000000000000000JOR"),
    fetchEurostatVacancyRate(),
  ]);

  const [joltsLevel, joltsRate, euVacancy] = await Promise.all([
    persistAnchor(
      {
        id: "us-jolts-openings",
        agency: "BLS",
        datasetId: "JTS000000000000000JOL",
        region: "US",
        label: "US Job Openings (JOLTS)",
        unit: "thousands",
        frequency: "M",
        sourceUrl: "https://www.bls.gov/jlt/",
        license: BLS_LICENSE,
      },
      rawJoltsLevel,
    ),
    persistAnchor(
      {
        id: "us-jolts-rate",
        agency: "BLS",
        datasetId: "JTS000000000000000JOR",
        region: "US",
        label: "US Job Openings Rate",
        unit: "percent",
        frequency: "M",
        sourceUrl: "https://www.bls.gov/jlt/",
        license: BLS_LICENSE,
      },
      rawJoltsRate,
    ),
    persistAnchor(
      {
        id: "eu-vacancy-rate",
        agency: "Eurostat",
        datasetId: "jvs_q_nace2",
        region: "EU",
        label: "EU27 Job Vacancy Rate",
        unit: "percent",
        frequency: "Q",
        sourceUrl: "https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Job_vacancy_statistics",
        license: EUROSTAT_LICENSE,
      },
      rawEuVacancy,
    ),
  ]);

  const anchors: MacroAnchorItem[] = [
    {
      id: "us-jolts-openings",
      region: "US",
      label: "US Job Openings (JOLTS)",
      source: "BLS",
      sourceUrl: "https://www.bls.gov/jlt/",
      value: joltsLevel ? `${joltsLevel.formatted}k` : null,
      period: joltsLevel?.period ?? null,
      unit: "thousands",
      license: BLS_LICENSE,
    },
    {
      id: "us-jolts-rate",
      region: "US",
      label: "US Job Openings Rate",
      source: "BLS",
      sourceUrl: "https://www.bls.gov/jlt/",
      value: joltsRate ? `${joltsRate.formatted}%` : null,
      period: joltsRate?.period ?? null,
      unit: "percent",
      license: BLS_LICENSE,
    },
    {
      id: "eu-vacancy-rate",
      region: "EU",
      label: "EU27 Job Vacancy Rate",
      source: "Eurostat",
      sourceUrl: "https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Job_vacancy_statistics",
      value: euVacancy ? `${euVacancy.formatted}%` : null,
      period: euVacancy?.period ?? null,
      unit: "percent",
      license: EUROSTAT_LICENSE,
    },
  ];

  const hasLiveOrStored = anchors.some((a) => a.value !== null);
  cached = { fetchedAt: Date.now(), ttlMs: hasLiveOrStored ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS, anchors };
  return { anchors, fetchedAt: new Date(cached.fetchedAt).toISOString() };
}
