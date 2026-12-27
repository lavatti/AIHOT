import { sql } from "@aihot/backend/db";

export interface CountryInfo {
  code: string;
  name: string;
  region: string;
  currency: string;
}

export const COUNTRY_SEED: readonly CountryInfo[] = [
  { code: "US", name: "United States", region: "North America", currency: "USD" },
  { code: "GB", name: "United Kingdom", region: "Europe", currency: "GBP" },
  { code: "EU", name: "European Union", region: "Europe", currency: "EUR" },
  { code: "DE", name: "Germany", region: "Europe", currency: "EUR" },
  { code: "FR", name: "France", region: "Europe", currency: "EUR" },
  { code: "CA", name: "Canada", region: "North America", currency: "CAD" },
  { code: "AU", name: "Australia", region: "Asia-Pacific", currency: "AUD" },
  { code: "JP", name: "Japan", region: "Asia-Pacific", currency: "JPY" },
  { code: "IN", name: "India", region: "Asia-Pacific", currency: "INR" },
  { code: "SG", name: "Singapore", region: "Asia-Pacific", currency: "SGD" },
  { code: "EG", name: "Egypt", region: "MENA", currency: "EGP" },
  { code: "AE", name: "United Arab Emirates", region: "MENA", currency: "AED" },
  { code: "SA", name: "Saudi Arabia", region: "MENA", currency: "SAR" },
  { code: "GLOBAL", name: "Global / Multi-Country", region: "Global", currency: "USD" },
];

const COUNTRY_PATTERNS: ReadonlyArray<{ code: string; pattern: RegExp; confidence: number }> = [
  { code: "US", pattern: /\b(u\.?s\.?a?|united states|american|bls|bureau of labor statistics|federal reserve|california|new york|texas)\b/i, confidence: 0.9 },
  { code: "GB", pattern: /\b(u\.?k\.?|united kingdom|britain|british|england|london|ons|bank of england)\b/i, confidence: 0.9 },
  { code: "EU", pattern: /\b(eu|european union|eurozone|eurostat|brussels|european commission)\b/i, confidence: 0.85 },
  { code: "DE", pattern: /\b(germany|german|berlin|munich|bundesagentur)\b/i, confidence: 0.85 },
  { code: "FR", pattern: /\b(france|french|paris)\b/i, confidence: 0.85 },
  { code: "CA", pattern: /\b(canada|canadian|toronto|ottawa|statcan)\b/i, confidence: 0.85 },
  { code: "AU", pattern: /\b(australia|australian|sydney|melbourne)\b/i, confidence: 0.85 },
  { code: "JP", pattern: /\b(japan|japanese|tokyo)\b/i, confidence: 0.85 },
  { code: "IN", pattern: /\b(india|indian|bengaluru|bangalore|mumbai)\b/i, confidence: 0.85 },
  { code: "SG", pattern: /\b(singapore)\b/i, confidence: 0.85 },
  { code: "EG", pattern: /\b(egypt|egyptian|cairo|alexandria|capmas|central bank of egypt|egp)\b/i, confidence: 0.9 },
  { code: "AE", pattern: /\b(uae|united arab emirates|dubai|abu dhabi|sharjah|aed)\b/i, confidence: 0.9 },
  { code: "SA", pattern: /\b(saudi arabia|saudi|riyadh|jeddah|neom|sar)\b/i, confidence: 0.9 },
];

const KNOWN_COUNTRY_CODES = new Set(COUNTRY_SEED.map((c) => c.code));

export function detectCountriesFromText(
  title: string,
  summary = "",
  tags: readonly string[] = [],
  sourceTags: readonly string[] = [],
): Array<{ code: string; confidence: number }> {
  const hay = `${title}\n${summary}\n${tags.join(" ")}`;
  const matches: Array<{ code: string; confidence: number }> = [];
  const seen = new Set<string>();
  for (const rule of COUNTRY_PATTERNS) {
    if (rule.pattern.test(hay)) {
      matches.push({ code: rule.code, confidence: rule.confidence });
      seen.add(rule.code);
    }
  }
  for (const st of sourceTags) {
    if (!st.startsWith("country:")) continue;
    const code = st.slice("country:".length).trim().toUpperCase();
    if (code && code !== "GLOBAL" && KNOWN_COUNTRY_CODES.has(code) && !seen.has(code)) {
      matches.push({ code, confidence: 0.75 });
      seen.add(code);
    }
  }
  if (matches.length === 0) {
    matches.push({ code: "GLOBAL", confidence: 0.6 });
  }
  return matches;
}

export async function ensureCountriesSeeded(): Promise<void> {
  for (const c of COUNTRY_SEED) {
    await sql`
      INSERT INTO countries (code, name, region, currency)
      VALUES (${c.code}, ${c.name}, ${c.region}, ${c.currency})
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name,
        region = EXCLUDED.region,
        currency = EXCLUDED.currency,
        updated_at = now()
    `;
  }
}

export async function syncCountryArticleTags(limit = 200): Promise<number> {
  await ensureCountriesSeeded();
  const rows = await sql<Array<{ article_id: string; title: string; summary: string | null; tags: string[]; source_tags: string[] | null }>>`
    SELECT p.article_id, p.title, p.summary, p.tags, s.tags AS source_tags
    FROM publications p
    LEFT JOIN sources s ON s.id = p.source_id
    LEFT JOIN country_article_tags cat ON cat.article_id = p.article_id
    WHERE p.visibility = 'public'
      AND cat.article_id IS NULL
    ORDER BY p.timeline_at DESC
    LIMIT ${limit}
  `;
  let tagged = 0;
  for (const row of rows) {
    const detected = detectCountriesFromText(row.title, row.summary ?? "", row.tags ?? [], row.source_tags ?? []);
    for (const d of detected) {
      await sql`
        INSERT INTO country_article_tags (article_id, country_code, confidence)
        VALUES (${row.article_id}, ${d.code}, ${d.confidence})
        ON CONFLICT (article_id, country_code) DO NOTHING
      `;
    }
    tagged += 1;
  }
  return tagged;
}

export async function listCountriesSummary() {
  await ensureCountriesSeeded();
  const rows = await sql<Array<CountryInfo & { article_count: number }>>`
    SELECT c.code, c.name, c.region, c.currency, count(cat.article_id)::int AS article_count
    FROM countries c
    LEFT JOIN country_article_tags cat ON cat.country_code = c.code
    WHERE c.active_flag = true
    GROUP BY c.code, c.name, c.region, c.currency
    ORDER BY article_count DESC, c.code ASC
  `;
  return { countries: rows };
}

export async function getCountryDossier(code: string) {
  await ensureCountriesSeeded();
  const upper = code.toUpperCase();
  const [country] = await sql<CountryInfo[]>`
    SELECT code, name, region, currency
    FROM countries
    WHERE code = ${upper} AND active_flag = true
    LIMIT 1
  `;
  if (!country) return null;
  const articles = await sql<Array<{
    article_id: string;
    title: string;
    summary: string | null;
    category: string | null;
    score: number | null;
    timeline_at: string;
    confidence: string;
  }>>`
    SELECT p.article_id, p.title, p.summary, p.category, p.score, p.timeline_at::text AS timeline_at, cat.confidence::text AS confidence
    FROM country_article_tags cat
    JOIN publications p ON p.article_id = cat.article_id
    WHERE cat.country_code = ${upper} AND p.visibility = 'public'
    ORDER BY p.timeline_at DESC, cat.extracted_at DESC
    LIMIT 30
  `;
  return { country, articles };
}
