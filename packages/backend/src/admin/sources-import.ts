import { audit } from "../audit.ts";
import { sql } from "../db.ts";
import { JINA_PREFIX } from "../providers/jina.ts";

export type ImportFormat = "csv" | "opml" | "json";
export type ImportParticipation = "editorial" | "hot_signal" | "isolated";
export type ImportTier = "T1" | "T1_5" | "T2";

export interface SourceImportCandidate {
  id: string;
  name: string;
  kind: "rss" | "web_list" | "json_list";
  url: string;
  tier: ImportTier;
  participation_mode: ImportParticipation;
  interval_minutes: number;
  country_code?: string;
  industry_slug?: string;
  long_tail?: boolean;
  tags: string[];
  enabled: boolean;
}

export interface SourceImportRowResult {
  line: number;
  id: string;
  name: string;
  url: string;
  status: "ready" | "created" | "skipped_duplicate" | "invalid";
  reason?: string;
  tags: string[];
}

export interface SourceImportSummary {
  dryRun: boolean;
  format: ImportFormat;
  total: number;
  created: number;
  ready: number;
  skippedDuplicate: number;
  invalid: number;
  rows: SourceImportRowResult[];
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;

export function slugifySourceId(raw: string, fallbackUrl?: string): string {
  let base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 68);
  if (base.length < 3 && fallbackUrl) {
    try {
      base = new URL(fallbackUrl).hostname.replace(/^www\./, "").replace(/[^a-z0-9]+/g, "-").slice(0, 68);
    } catch {
      base = "source";
    }
  }
  if (!base.startsWith("rss-") && !base.startsWith("web-") && !base.startsWith("json-")) {
    base = `rss-${base}`;
  }
  base = base.replace(/-+$/g, "").slice(0, 79);
  return base.length >= 3 ? base : `rss-src-${Math.abs(hashText(fallbackUrl ?? raw)).toString(36).slice(0, 6)}`;
}

function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeImportUrl(raw: string, allowPaidListing = false): { url: string | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { url: null, error: "Empty URL" };
  if (!allowPaidListing && trimmed.startsWith(JINA_PREFIX)) {
    return { url: null, error: "Paid Jina proxy URL blocked by default" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { url: null, error: "Invalid URL" };
  }
  if (!/^https?:$/.test(parsed.protocol)) return { url: null, error: "Only http/https URLs allowed" };
  if (parsed.username || parsed.password) return { url: null, error: "URL credentials forbidden" };
  return { url: parsed.toString() };
}

function splitCsvLine(line: string, delimiter = ","): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(headerLine: string): string {
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  const semis = (headerLine.match(/;/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  if (tabs >= semis && tabs >= commas && tabs > 0) return "\t";
  if (semis > commas && semis > 0) return ";";
  return ",";
}

function xmlAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"|\\b${name}\\s*=\\s*'([^']*)'`, "i");
  const m = tag.match(re);
  return (m?.[1] ?? m?.[2] ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

export function parseSourceImport(
  format: ImportFormat,
  content: string,
  opts: { allowPaidListing?: boolean; defaultLongTail?: boolean } = {},
): { candidates: SourceImportCandidate[]; invalid: SourceImportRowResult[] } {
  const candidates: SourceImportCandidate[] = [];
  const invalid: SourceImportRowResult[] = [];
  const defaultLongTail = opts.defaultLongTail ?? true;

  const pushRecord = (line: number, raw: Record<string, unknown>) => {
    const name = String(raw.name ?? raw.title ?? "").trim().slice(0, 200);
    const rawUrl = String(raw.url ?? raw.feedUrl ?? raw.xmlUrl ?? "").trim();
    const { url, error } = normalizeImportUrl(rawUrl, opts.allowPaidListing);
    if (!name || !url || error) {
      invalid.push({
        line,
        id: "",
        name: name || "(unnamed)",
        url: rawUrl,
        status: "invalid",
        reason: !name ? "Missing source name" : (error ?? "Invalid URL"),
        tags: [],
      });
      return;
    }
    const kindRaw = String(raw.kind ?? "rss").trim().toLowerCase();
    const kind: "rss" | "web_list" | "json_list" = kindRaw === "web_list" || kindRaw === "json_list" ? kindRaw : "rss";
    const tierRaw = String(raw.tier ?? "T2").trim().toUpperCase().replace(".", "_");
    const tier: ImportTier = tierRaw === "T1" || tierRaw === "T1_5" ? tierRaw : "T2";
    const modeRaw = String(raw.participation_mode ?? raw.mode ?? "editorial").trim().toLowerCase();
    const participation_mode: ImportParticipation =
      modeRaw === "hot_signal" || modeRaw === "isolated" ? modeRaw : "editorial";
    const longTail = raw.long_tail !== undefined
      ? Boolean(raw.long_tail === true || raw.long_tail === "true" || raw.long_tail === "1")
      : defaultLongTail && tier === "T2";
    const intervalRaw = Number(raw.interval_minutes ?? raw.interval ?? (longTail ? 360 : participation_mode === "hot_signal" ? 30 : 60));
    const interval_minutes = Number.isFinite(intervalRaw) ? Math.max(10, Math.min(1440, Math.round(intervalRaw))) : 360;

    const countryCode = String(raw.country_code ?? raw.country ?? "").trim().toUpperCase();
    const industrySlug = String(raw.industry_slug ?? raw.industry ?? "").trim().toLowerCase();
    const tags = new Set<string>();
    if (Array.isArray(raw.tags)) {
      for (const t of raw.tags) if (String(t).trim()) tags.add(String(t).trim());
    } else if (typeof raw.tags === "string" && raw.tags.trim()) {
      for (const t of raw.tags.split(/[;|]/)) if (t.trim()) tags.add(t.trim());
    }
    if (countryCode && /^[A-Z]{2,6}$/.test(countryCode)) tags.add(`country:${countryCode}`);
    if (industrySlug && /^[a-z0-9-]+$/.test(industrySlug)) tags.add(`industry:${industrySlug}`);
    if (longTail) tags.add("tier:long_tail");

    const rawId = String(raw.id ?? "").trim().toLowerCase();
    const id = SLUG_RE.test(rawId) ? rawId : slugifySourceId(name, url);
    const enabled = raw.enabled === undefined ? true : !(raw.enabled === false || raw.enabled === "false" || raw.enabled === "0");

    candidates.push({
      id,
      name,
      kind,
      url,
      tier,
      participation_mode,
      interval_minutes,
      ...(countryCode ? { country_code: countryCode } : {}),
      ...(industrySlug ? { industry_slug: industrySlug } : {}),
      long_tail: longTail,
      tags: [...tags],
      enabled,
    });
  };

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return {
        candidates: [],
        invalid: [{ line: 1, id: "", name: "(json)", url: "", status: "invalid", reason: "Invalid JSON syntax", tags: [] }],
      };
    }
    if (!Array.isArray(parsed)) {
      return {
        candidates: [],
        invalid: [{ line: 1, id: "", name: "(json)", url: "", status: "invalid", reason: "Expected JSON array of sources", tags: [] }],
      };
    }
    parsed.forEach((item, idx) => {
      if (item && typeof item === "object") pushRecord(idx + 1, item as Record<string, unknown>);
      else invalid.push({ line: idx + 1, id: "", name: "(invalid)", url: "", status: "invalid", reason: "Expected object row", tags: [] });
    });
    return { candidates, invalid };
  }

  if (format === "opml") {
    const outlines = content.match(/<outline\b[^>]*>/gi) ?? [];
    let line = 0;
    for (const tag of outlines) {
      const xmlUrl = xmlAttr(tag, "xmlUrl");
      if (!xmlUrl) continue;
      line += 1;
      const title = xmlAttr(tag, "title") || xmlAttr(tag, "text");
      const category = xmlAttr(tag, "category");
      pushRecord(line, {
        name: title,
        url: xmlUrl,
        kind: "rss",
        industry_slug: category ? category.toLowerCase().replace(/[^a-z0-9]+/g, "-") : undefined,
      });
    }
    return { candidates, invalid };
  }

  // CSV / TSV / semicolon-separated (with UTF-8 BOM stripping)
  const cleanContent = content.replace(/^\uFEFF/, "");
  const lines = cleanContent.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { candidates, invalid };
  const delimiter = detectDelimiter(lines[0]!);
  const headers = splitCsvLine(lines[0]!, delimiter).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/\s+/g, "_"));
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!, delimiter);
    const rec: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] ?? "";
    });
    pushRecord(i + 1, rec);
  }
  return { candidates, invalid };
}

function canonicalKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "").toLowerCase()}${u.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export async function importSourcesBatch(
  input: {
    format: ImportFormat;
    content: string;
    dryRun?: boolean;
    allowPaidListing?: boolean;
    defaultLongTail?: boolean;
    reason?: string;
  },
  actor: string,
): Promise<SourceImportSummary> {
  const dryRun = input.dryRun !== false;
  const { candidates, invalid } = parseSourceImport(input.format, input.content, {
    allowPaidListing: input.allowPaidListing,
    defaultLongTail: input.defaultLongTail,
  });

  const existing = await sql<Array<{ id: string; kind: string; config: Record<string, unknown> }>>`
    SELECT id, kind, config FROM sources
  `;
  const existingIds = new Set(existing.map((r) => r.id));
  const existingUrls = new Set(
    existing
      .map((r) => String(r.kind === "rss" ? r.config?.feedUrl ?? "" : r.config?.url ?? ""))
      .filter(Boolean)
      .map(canonicalKey),
  );

  const seenBatchIds = new Set<string>();
  const seenBatchUrls = new Set<string>();
  const rows: SourceImportRowResult[] = [...invalid];
  const toInsert: SourceImportCandidate[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]!;
    const key = canonicalKey(c.url);
    if (existingUrls.has(key) || seenBatchUrls.has(key)) {
      rows.push({
        line: i + 1,
        id: c.id,
        name: c.name,
        url: c.url,
        status: "skipped_duplicate",
        reason: existingUrls.has(key) ? "URL already exists in sources" : "Duplicate URL in import batch",
        tags: c.tags,
      });
      continue;
    }
    let uniqueId = c.id;
    let suffix = 2;
    while (existingIds.has(uniqueId) || seenBatchIds.has(uniqueId)) {
      uniqueId = `${c.id.slice(0, 72)}-${suffix++}`;
    }
    const finalCandidate = { ...c, id: uniqueId };
    seenBatchIds.add(uniqueId);
    seenBatchUrls.add(key);
    toInsert.push(finalCandidate);
    rows.push({
      line: i + 1,
      id: uniqueId,
      name: c.name,
      url: c.url,
      status: dryRun ? "ready" : "created",
      tags: c.tags,
    });
  }

  let created = 0;
  if (!dryRun && toInsert.length > 0) {
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext('admin-source-identity'))`;
      for (const c of toInsert) {
        const config = c.kind === "rss" ? { feedUrl: c.url } : { url: c.url };
        const jitterMinutes = Math.floor(Math.random() * c.interval_minutes);
        await tx`
          INSERT INTO sources (
            id, name, kind, config, tier, participation_mode,
            interval_minutes, tags, enabled, health, next_fetch_at, created_at, updated_at
          ) VALUES (
            ${c.id}, ${c.name}, ${c.kind}, ${tx.json(config as never)}, ${c.tier}, ${c.participation_mode},
            ${c.interval_minutes}, ${tx.array(c.tags)}, ${c.enabled}, ${c.enabled ? "unknown" : "paused"},
            now() + make_interval(mins => ${jitterMinutes}), now(), now()
          )
          ON CONFLICT (id) DO NOTHING
        `;
        created += 1;
      }
      await audit(
        actor,
        "source.bulk_import",
        `sources:import:${input.format}`,
        input.reason ?? null,
        null,
        { format: input.format, total: toInsert.length, created, skipped: rows.filter((r) => r.status === "skipped_duplicate").length },
        { db: tx },
      );
    });
  }

  return {
    dryRun,
    format: input.format,
    total: candidates.length + invalid.length,
    created,
    ready: dryRun ? toInsert.length : 0,
    skippedDuplicate: rows.filter((r) => r.status === "skipped_duplicate").length,
    invalid: invalid.length,
    rows,
  };
}
