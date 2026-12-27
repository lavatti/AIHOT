// Sitemap XML discovery & parser (Sitemap 0.9 <urlset>, <sitemapindex>, and Google News <news:news>).
// Reuses fast-xml-parser, assertPublicUrl, isBlockedAddress, and normalizeUrl (zero new deps).
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { createHash } from "node:crypto";
import net from "node:net";
import { assertPublicUrl, isBlockedAddress, normalizeUrl } from "../lib/url.ts";
import { readPublicationDate } from "./dates.ts";
import type { Candidate } from "./types.ts";

export const DEFAULT_SITEMAP_MAX_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DEFAULT_SITEMAP_MAX_ENTRIES = 500;
export const DEFAULT_SITEMAP_MAX_CHILDREN = 10;

export class SitemapParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SitemapParseError";
  }
}

export interface SitemapEntry {
  url: string;
  normalizedUrl: string;
  lastmod: string | null;
  publishedAt: Date | null;
  publicationTime: string | null;
  title: string | null;
  publisherName: string | null;
  keywords: string[];
  changefreq: string | null;
  priority: number | null;
}

export interface SitemapParseResult {
  kind: "urlset" | "sitemapindex";
  entries: SitemapEntry[];
  childSitemaps: string[];
  skippedUnsafe: number;
  skippedFiltered: number;
  contentSha256: string;
}

export interface SitemapParseOptions {
  maxBytes?: number;
  maxEntries?: number;
  maxChildren?: number;
  utcOffset?: string;
  includePatterns?: readonly RegExp[];
  excludePatterns?: readonly RegExp[];
  /** Reject unsafe/non-public literal hosts (localhost, private IPv4/IPv6, metadata). Default: true. */
  enforcePublicHosts?: boolean;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  processEntities: { enabled: true, maxTotalExpansions: 1000, maxExpansionDepth: 2, maxExpandedLength: 1_000_000 },
  htmlEntities: true,
  trimValues: true,
});

function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (value && typeof value === "object" && "#text" in value) {
    return asText((value as Record<string, unknown>)["#text"]);
  }
  return "";
}

function isBlockedHostLiteral(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (!host) return true;
  if (
    host === "localhost"
    || host.endsWith(".localhost")
    || host.endsWith(".internal")
    || host === "metadata.google.internal"
  ) {
    return true;
  }
  if (net.isIP(host) !== 0) {
    return isBlockedAddress(host);
  }
  return false;
}

function isAllowedSitemapUrl(raw: string, baseUrl: string, enforcePublicHosts: boolean): { url: string; normalized: string } | null {
  if (!raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim(), baseUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (enforcePublicHosts && isBlockedHostLiteral(parsed.hostname)) {
    return null;
  }
  const url = parsed.toString();
  const normalized = normalizeUrl(url) ?? url;
  return { url, normalized };
}

function matchesFilters(url: string, opts: SitemapParseOptions): boolean {
  if (opts.includePatterns && opts.includePatterns.length > 0) {
    if (!opts.includePatterns.some((re) => re.test(url))) return false;
  }
  if (opts.excludePatterns && opts.excludePatterns.length > 0) {
    if (opts.excludePatterns.some((re) => re.test(url))) return false;
  }
  return true;
}

function tsOrNegInf(date: Date | null): number {
  return date ? date.getTime() : Number.NEGATIVE_INFINITY;
}

/**
 * Pure, deterministic Sitemap XML parser supporting:
 * - Sitemap 0.9 `<urlset>`
 * - `<sitemapindex>`
 * - Google News `<news:news>` extensions
 */
export function parseSitemapXml(
  xml: string,
  baseUrl: string,
  opts: SitemapParseOptions = {},
): SitemapParseResult {
  const maxBytes = opts.maxBytes ?? DEFAULT_SITEMAP_MAX_BYTES;
  const maxEntries = opts.maxEntries ?? DEFAULT_SITEMAP_MAX_ENTRIES;
  const maxChildren = opts.maxChildren ?? DEFAULT_SITEMAP_MAX_CHILDREN;
  const enforcePublicHosts = opts.enforcePublicHosts ?? true;
  const utcOffset = opts.utcOffset ?? "+00:00";

  const byteLength = Buffer.byteLength(xml, "utf8");
  if (byteLength > maxBytes) {
    throw new SitemapParseError(`Sitemap exceeds max size (${byteLength} > ${maxBytes} bytes)`);
  }
  if (!xml.trim()) {
    throw new SitemapParseError("Sitemap XML is empty");
  }
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) {
    throw new SitemapParseError("Invalid sitemap XML: DOCTYPE and ENTITY declarations are forbidden");
  }
  const valid = XMLValidator.validate(xml);
  if (valid !== true) {
    const reason = typeof valid === "object" && valid?.err?.msg ? valid.err.msg : "malformed XML";
    throw new SitemapParseError(`Invalid sitemap XML: ${reason}`);
  }

  let doc: Record<string, any>;
  try {
    doc = xmlParser.parse(xml) as Record<string, any>;
  } catch (err) {
    throw new SitemapParseError(`Invalid sitemap XML: ${err instanceof Error ? err.message : String(err)}`);
  }
  const contentSha256 = createHash("sha256").update(xml).digest("hex");

  // 1. Sitemap Index (<sitemapindex>)
  if (doc.sitemapindex && typeof doc.sitemapindex === "object") {
    const seen = new Set<string>();
    const childSitemaps: string[] = [];
    let skippedUnsafe = 0;
    let skippedFiltered = 0;

    for (const node of asArray<Record<string, any>>(doc.sitemapindex.sitemap)) {
      if (childSitemaps.length >= maxChildren) break;
      const loc = asText(node?.loc);
      const safe = isAllowedSitemapUrl(loc, baseUrl, enforcePublicHosts);
      if (!safe) {
        skippedUnsafe += 1;
        continue;
      }
      if (!matchesFilters(safe.url, opts)) {
        skippedFiltered += 1;
        continue;
      }
      if (!seen.has(safe.normalized)) {
        seen.add(safe.normalized);
        childSitemaps.push(safe.url);
      }
    }
    return { kind: "sitemapindex", entries: [], childSitemaps, skippedUnsafe, skippedFiltered, contentSha256 };
  }

  // 2. Standard Urlset (<urlset>)
  if (doc.urlset && typeof doc.urlset === "object") {
    const byNorm = new Map<string, SitemapEntry>();
    let skippedUnsafe = 0;
    let skippedFiltered = 0;

    for (const node of asArray<Record<string, any>>(doc.urlset.url)) {
      const loc = asText(node?.loc);
      const safe = isAllowedSitemapUrl(loc, baseUrl, enforcePublicHosts);
      if (!safe) {
        skippedUnsafe += 1;
        continue;
      }
      if (!matchesFilters(safe.url, opts)) {
        skippedFiltered += 1;
        continue;
      }

      const existing = byNorm.get(safe.normalized);
      if (!existing && byNorm.size >= maxEntries) continue;

      const news = node?.["news:news"] as Record<string, any> | undefined;
      const newsDateRaw = asText(news?.["news:publication_date"]);
      const lastmod = asText(node?.lastmod) || null;
      const newsDate = newsDateRaw ? readPublicationDate(newsDateRaw, utcOffset) : { publishedAt: null, publicationTime: null };
      const parsedDate = newsDate.publishedAt
        ? newsDate
        : (lastmod ? readPublicationDate(lastmod, utcOffset) : { publishedAt: null, publicationTime: null });

      const title = asText(news?.["news:title"]) || null;
      const publisherName = asText(news?.["news:publication"]?.["news:name"]) || null;
      const rawKeywords = asText(news?.["news:keywords"]);
      const keywords = rawKeywords
        ? rawKeywords.split(",").map((k) => k.trim()).filter(Boolean)
        : [];
      const changefreq = asText(node?.changefreq) || null;
      const rawPriority = asText(node?.priority);
      const prioNum = rawPriority ? Number(rawPriority) : Number.NaN;
      const priority = Number.isFinite(prioNum) && prioNum >= 0 && prioNum <= 1 ? prioNum : null;

      const entry: SitemapEntry = {
        url: safe.url,
        normalizedUrl: safe.normalized,
        lastmod,
        publishedAt: parsedDate.publishedAt,
        publicationTime: parsedDate.publicationTime,
        title,
        publisherName,
        keywords,
        changefreq,
        priority,
      };

      if (!existing) {
        byNorm.set(safe.normalized, entry);
      } else {
        const useNextDate = tsOrNegInf(entry.publishedAt) > tsOrNegInf(existing.publishedAt);
        byNorm.set(safe.normalized, {
          url: useNextDate ? entry.url : existing.url,
          normalizedUrl: existing.normalizedUrl,
          lastmod: entry.lastmod && (!existing.lastmod || entry.lastmod > existing.lastmod) ? entry.lastmod : existing.lastmod,
          publishedAt: useNextDate ? entry.publishedAt : existing.publishedAt,
          publicationTime: useNextDate ? entry.publicationTime : existing.publicationTime,
          title: existing.title ?? entry.title,
          publisherName: existing.publisherName ?? entry.publisherName,
          keywords: [...new Set([...existing.keywords, ...entry.keywords])],
          changefreq: existing.changefreq ?? entry.changefreq,
          priority: existing.priority ?? entry.priority,
        });
      }
    }

    const entries = [...byNorm.values()].sort(
      (a, b) => tsOrNegInf(b.publishedAt) - tsOrNegInf(a.publishedAt),
    );
    return { kind: "urlset", entries, childSitemaps: [], skippedUnsafe, skippedFiltered, contentSha256 };
  }

  throw new SitemapParseError("Unsupported XML root: expected <urlset> or <sitemapindex>");
}

/** Converts parsed sitemap entries to existing pipeline Candidate objects (publication data class). */
export function sitemapEntriesToCandidates(entries: readonly SitemapEntry[]): Candidate[] {
  return entries.map((e) => ({
    url: e.url,
    title: e.title ?? e.url,
    publishedAt: e.publishedAt,
    publicationTime: e.publicationTime,
    bodyStatus: "pending",
    categories: e.keywords.length > 0 ? e.keywords : undefined,
    raw: {
      discovery: "sitemap",
      lastmod: e.lastmod,
      changefreq: e.changefreq,
      priority: e.priority,
      publisherName: e.publisherName,
    },
  }));
}

/** Validates MIME type for sitemap responses (XML or gzip-unpacked text/plain served by some agencies). */
export function isAllowedSitemapContentType(contentType: string | null): boolean {
  if (!contentType) return true; // Some static hosts omit Content-Type on .xml
  const base = contentType.split(";")[0]!.trim().toLowerCase();
  return (
    base === "application/xml"
    || base === "text/xml"
    || base === "application/rss+xml"
    || base === "application/atom+xml"
    || base === "text/plain"
  );
}

/** Runtime SSRF preflight helper reusing existing assertPublicUrl and rejecting credentialed URLs. */
export async function validateSitemapFetchUrl(url: string): Promise<URL> {
  const parsed = await assertPublicUrl(url);
  if (parsed.username || parsed.password) {
    throw new SitemapParseError("Credentialed sitemap URLs are forbidden");
  }
  return parsed;
}
