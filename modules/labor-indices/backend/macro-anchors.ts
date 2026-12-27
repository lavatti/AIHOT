// Official public macro-economic labour-market anchors (BLS Public API v1 & Eurostat JSON).
// Zero paid keys required; gracefully degrades to null values if upstream endpoints are unreachable.

export interface MacroAnchorItem {
  id: string;
  region: "US" | "EU";
  label: string;
  source: string;
  sourceUrl: string;
  value: string | null;
  period: string | null;
  unit: string;
}

const CACHE_TTL_MS = 6 * 3600_000;
let cached: { fetchedAt: number; anchors: MacroAnchorItem[] } | null = null;

async function fetchBlsSeries(seriesId: string): Promise<{ value: string; period: string } | null> {
  try {
    const res = await fetch(`https://api.bls.gov/publicAPI/v1/timeseries/data/${encodeURIComponent(seriesId)}`, {
      headers: { accept: "application/json", "user-agent": "LabourLens/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      Results?: { series?: Array<{ data?: Array<{ year?: string; periodName?: string; value?: string }> }> };
    };
    const latest = json.Results?.series?.[0]?.data?.[0];
    if (!latest?.value || !latest.year) return null;
    return { value: latest.value, period: `${latest.periodName ?? ""} ${latest.year}`.trim() };
  } catch {
    return null;
  }
}

async function fetchEurostatVacancyRate(): Promise<{ value: string; period: string } | null> {
  try {
    const url = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/jvs_q_nace2?geo=EU27_2020&indic_em=JOBRATE&nace_r2=B-S&s_adj=SA&sizeclas=TOTAL&lastTimePeriod=1";
    const res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "LabourLens/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      value?: Record<string, number>;
      dimension?: { time?: { category?: { label?: Record<string, string> } } };
    };
    const vals = Object.values(json.value ?? {});
    const times = Object.keys(json.dimension?.time?.category?.label ?? {});
    if (vals.length === 0 || typeof vals[0] !== "number") return null;
    return { value: vals[0].toFixed(1), period: times[0] ?? "latest" };
  } catch {
    return null;
  }
}

export async function getMacroAnchors(): Promise<{ anchors: MacroAnchorItem[]; fetchedAt: string }> {
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { anchors: cached.anchors, fetchedAt: new Date(cached.fetchedAt).toISOString() };
  }

  const [joltsLevel, joltsRate, euVacancy] = await Promise.all([
    fetchBlsSeries("JTS000000000000000JOL"),
    fetchBlsSeries("JTS000000000000000JOR"),
    fetchEurostatVacancyRate(),
  ]);

  const anchors: MacroAnchorItem[] = [
    {
      id: "us-jolts-openings",
      region: "US",
      label: "US Job Openings (JOLTS)",
      source: "BLS",
      sourceUrl: "https://www.bls.gov/jlt/",
      value: joltsLevel ? `${joltsLevel.value}k` : null,
      period: joltsLevel?.period ?? null,
      unit: "thousands",
    },
    {
      id: "us-jolts-rate",
      region: "US",
      label: "US Job Openings Rate",
      source: "BLS",
      sourceUrl: "https://www.bls.gov/jlt/",
      value: joltsRate ? `${joltsRate.value}%` : null,
      period: joltsRate?.period ?? null,
      unit: "percent",
    },
    {
      id: "eu-vacancy-rate",
      region: "EU",
      label: "EU27 Job Vacancy Rate",
      source: "Eurostat",
      sourceUrl: "https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Job_vacancy_statistics",
      value: euVacancy ? `${euVacancy.value}%` : null,
      period: euVacancy?.period ?? null,
      unit: "percent",
    },
  ];

  cached = { fetchedAt: Date.now(), anchors };
  return { anchors, fetchedAt: new Date(cached.fetchedAt).toISOString() };
}
