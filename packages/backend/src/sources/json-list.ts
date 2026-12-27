// JSON sources: plain JSON APIs, JSON embedded in HTML (script tags, window variables).
import { load } from "cheerio";
import { credential } from "../config.ts";
import { languageHeaders, requireOk } from "../lib/http-fetch.ts";
import { JINA_PREFIX, jinaRead } from "../providers/jina.ts";
import { fetchConditionalListing, fetchListing, type ListingRead, type ListingValidator } from "./listing-fetch.ts";
import { collapseWhitespace, stripTags } from "../lib/text.ts";
import { readPublicationDate, type PublicationDate } from "./dates.ts";
import { FetchError, type Candidate, type SourceRow } from "./types.ts";
import { atsPostingsToCandidates, buildAtsFeedUrl, parseAtsJson, type AtsProvider } from "./ats.ts";

const ENV_REF_RE = /^env:(SOURCE_HEADER_[A-Z0-9_]{1,48})$/;
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const FORBIDDEN_HEADERS = new Set([
  "host", "content-length", "transfer-encoding", "connection",
  "keep-alive", "proxy-connection", "te", "trailer", "upgrade",
]);
const MAX_PAGINATION_PAGES = 5;

export interface JsonPaginationConfig {
  mode: "page" | "cursor" | "next_url";
  param?: string;
  nextPath?: string;
  maxPages?: number;
}

/** Validates a header name/value pair and rejects arbitrary non-prefixed `env:` references. */
export function isValidSourceHeaderEntry(name: string, value: unknown): boolean {
  if (typeof value !== "string") return false;
  if (!HEADER_NAME_RE.test(name) || FORBIDDEN_HEADERS.has(name.toLowerCase())) return false;
  if (/[\r\n\0]/.test(value)) return false;
  const trimmed = value.trim();
  if (trimmed.startsWith("env:") && !ENV_REF_RE.test(trimmed)) return false;
  return true;
}

/** Resolves `env:SOURCE_HEADER_*` references in source headers without storing plaintext secrets in sources.config. */
export function resolveJsonHeaders(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== "string") continue;
    if (!HEADER_NAME_RE.test(k) || FORBIDDEN_HEADERS.has(k.toLowerCase())) {
      throw new FetchError(`disallowed header name: "${k}"`);
    }
    if (/[\r\n\0]/.test(v)) {
      throw new FetchError(`invalid header value for "${k}"`);
    }
    const trimmed = v.trim();
    if (trimmed.startsWith("env:")) {
      const match = ENV_REF_RE.exec(trimmed);
      if (!match) {
        throw new FetchError(`header "${k}" env reference must use SOURCE_HEADER_ prefix`);
      }
      const resolved = process.env[match[1]!];
      if (!resolved) {
        throw new FetchError(`configured secret header "${k}" is unavailable`);
      }
      if (/[\r\n\0]/.test(resolved)) {
        throw new FetchError(`configured secret header "${k}" contains invalid characters`);
      }
      out[k] = resolved;
      continue;
    }
    out[k] = v;
  }
  return out;
}

function nextPageUrl(baseUrl: string, currentUrl: string, data: unknown, pageIndex: number, pg: JsonPaginationConfig): string | null {
  if (pg.mode === "page") {
    const u = new URL(baseUrl);
    u.searchParams.set(pg.param || "page", String(pageIndex + 1));
    return u.href;
  }
  if (pg.mode === "cursor") {
    if (!pg.nextPath) return null;
    const rawNext = getPath(data, pg.nextPath);
    if (rawNext === null || rawNext === undefined || rawNext === "") return null;
    const u = new URL(baseUrl);
    u.searchParams.set(pg.param || "cursor", String(rawNext));
    return u.href;
  }
  if (pg.mode === "next_url") {
    if (!pg.nextPath) return null;
    const rawNext = getPath(data, pg.nextPath);
    if (typeof rawNext !== "string" || !rawNext.trim()) return null;
    try {
      const baseOrigin = new URL(baseUrl).origin;
      const resolved = new URL(rawNext.trim(), currentUrl);
      if (resolved.protocol !== "https:" && resolved.protocol !== "http:") return null;
      if (resolved.username || resolved.password) return null;
      if (resolved.origin !== baseOrigin) return null;
      return resolved.href;
    } catch {
      return null;
    }
  }
  return null;
}

export function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  let cur: unknown = obj;
  for (const seg of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur) && /^\d+$/.test(seg)) cur = cur[Number(seg)];
    else if (typeof cur === "object") cur = (cur as Record<string, unknown>)[seg];
    else return undefined;
  }
  return cur;
}

function firstString(obj: unknown, paths: string[] | undefined): string | null {
  for (const p of paths ?? []) {
    const v = getPath(obj, p);
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return null;
}

/** "{path}" → encoded value, "{raw:path}" → raw value. Returns null when a referenced value is missing. */
export function renderTemplate(template: string, item: unknown): string | null {
  let missing = false;
  const out = template.replace(/\{(raw:)?([^}]+)\}/g, (_m, raw: string | undefined, path: string) => {
    const v = getPath(item, path);
    if (v === undefined || v === null || v === "") {
      missing = true;
      return "";
    }
    return raw ? String(v) : encodeURIComponent(String(v)).replace(/%2F/g, "/");
  });
  return missing ? null : out;
}

/** Calendar days and exact epoch/ISO times preserve the source's stated precision. */
export function toDate(v: unknown, unit: string | undefined, utcOffset: string | undefined): PublicationDate {
  const unknown = { publishedAt: null, publicationTime: null };
  if (v === null || v === undefined || v === "") return unknown;
  let text: string;
  try { text = String(v).trim(); } catch { return unknown; }
  if (unit === "epoch_ms" || unit === "epoch_s") {
    const date = new Date(Number(text) * (unit === "epoch_s" ? 1000 : 1));
    return Number.isFinite(date.getTime()) ? { publishedAt: date, publicationTime: date.toISOString() } : unknown;
  }
  if (unit === "yyyymmdd") {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
    return m ? readPublicationDate(`${m[1]}-${m[2]}-${m[3]}`, utcOffset) : unknown;
  }
  return readPublicationDate(text, utcOffset);
}

function findKey(obj: unknown, key: string, depth = 0): unknown {
  if (depth > 12 || obj === null || typeof obj !== "object") return undefined;
  if (!Array.isArray(obj) && key in (obj as Record<string, unknown>)) {
    const v = (obj as Record<string, unknown>)[key];
    if (Array.isArray(v)) return v;
  }
  for (const v of Object.values(obj as Record<string, unknown>)) {
    const found = findKey(v, key, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Where the object or array literal starting at `start` ends (exclusive), skipping brackets inside strings; -1 when it does not. */
function literalEnd(text: string, start: number): number {
  let depth = 0, inStr: string | null = null, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'") inStr = ch;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function embeddedJson(html: string, source: SourceRow): unknown {
  const mode = source.config.mode;
  if (mode === "html_window_var") {
    const name = String(source.config.windowVar);
    const re = new RegExp(`(?:window\\.)?${name.replace(/[$]/g, "\\$")}\\s*=\\s*`);
    const m = re.exec(html);
    if (!m) throw new FetchError(`window.${name} not found`);
    const start = m.index + m[0].length;
    const end = literalEnd(html, start);
    if (end > 0) return JSON.parse(html.slice(start, end));
    throw new FetchError(`window.${name} not terminated`);
  }
  // html_json_key: a JSON array can be named by its script's ID or by a key in the payload.
  const key = String(source.config.jsonKey);
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = m[1]!.trim();
    if (body.startsWith("[")) {
      const script = load(m[0])("script[type='application/json']");
      if (script.attr("id") === key) return { [key]: JSON.parse(body) };
    }
    // Flight payloads carry the key escaped inside a string (\"items\").
    if (!body.includes(`"${key}"`) && !body.includes(`\\"${key}\\"`)) continue;
    const candidates = [body, body.replace(/^[^{[]*/, "").replace(/;?\s*$/, "")];
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        const found = findKey(parsed, key);
        if (found) return { [key]: found };
      } catch {
        // Next.js flight payloads: self.__next_f.push([1,"..."])
      }
    }
    const flight = /"((?:[^"\\]|\\.)*)"\]\)\s*$/.exec(body);
    if (flight) {
      try {
        const decoded = JSON.parse(`"${flight[1]}"`) as string;
        // The key's own array, up to its matching bracket: its items may hold arrays of their own.
        const at = new RegExp(`"${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*:\\s*\\[`).exec(decoded);
        const start = at ? at.index + at[0].length - 1 : -1;
        const end = start < 0 ? -1 : literalEnd(decoded, start);
        if (end > 0) return { [key]: JSON.parse(decoded.slice(start, end)) };
      } catch {
        // keep scanning
      }
    }
  }
  throw new FetchError(`embedded key ${key} not found`);
}

/** The keys an operator needs at the layer where a path stopped. */
function keyList(obj: unknown): string {
  return Object.keys(obj as object).slice(0, 8).join(", ") || "none";
}

/** The deepest layer a path still reached: a wrong path and a field the upstream moved differ exactly here. */
function stoppedAt(data: unknown, path: string): string {
  let cur: unknown = data;
  let at = "(root)";
  for (const seg of path.split(".")) {
    if (cur === null || typeof cur !== "object") break;
    const next = Array.isArray(cur) && /^\d+$/.test(seg) ? cur[Number(seg)] : (cur as Record<string, unknown>)[seg];
    if (next === undefined) return `${at} (keys: ${keyList(cur)})`;
    cur = next;
    at = at === "(root)" ? seg : `${at}.${seg}`;
  }
  // A layer that is null or a scalar has no keys to list: failure envelopes often answer "data": null.
  return cur !== null && typeof cur === "object" ? `${at} (keys: ${keyList(cur)})` : `${at} (${cur === null ? "null" : `a ${typeof cur}`})`;
}

/** Failure envelopes answer 200 with the reason in a string field; a body without one still shows its keys. */
function upstreamReason(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  for (const key of ["message", "msg", "error"]) {
    const v = (data as Record<string, unknown>)[key];
    if (typeof v === "string" && v.trim()) return collapseWhitespace(v).slice(0, 120);
  }
  return null;
}

/** What an items path found instead of an array, where it stopped, and what the API itself said. */
function notAnArray(data: unknown, items: unknown, path: string | undefined): string {
  const found = items === undefined ? `nothing at ${stoppedAt(data, path ?? "")}`
    : items === null ? "null"
    : typeof items === "object" ? `an object with keys ${keyList(items)}`
    : `a ${typeof items}`;
  const reason = upstreamReason(data);
  return `items path ${path ?? "(root)"} did not resolve to an array: found ${found}${reason ? `; upstream said: ${reason}` : ""}`;
}

export async function readJsonList(source: SourceRow, opts: { force?: boolean } = {}): Promise<ListingRead> {
  const c = source.config;
  if (c.mode === "greenhouse" || c.mode === "lever" || c.mode === "ashby") {
    const provider = c.mode as AtsProvider;
    const board = String(c.board ?? "").trim();
    const atsUrl = buildAtsFeedUrl(provider, board);
    const headers: Record<string, string> = { accept: "application/json", ...languageHeaders(c.acceptLanguage), ...resolveJsonHeaders(c.headers) };
    const cond = await fetchConditionalListing(atsUrl, source, headers, {
      force: opts.force,
      cursorKey: "listing",
      redirectPolicy: "same-origin",
      method: "GET",
      timeoutMs: 25_000,
    });
    if (cond.notModified) return { candidates: [], validator: cond.validator, notModified: true };
    const text = requireOk(cond.res).text();
    let parsed: ReturnType<typeof parseAtsJson>;
    try {
      parsed = parseAtsJson(text, { provider, board });
    } catch (err) {
      throw new FetchError(err instanceof SyntaxError ? "response is not JSON" : err instanceof Error ? err.message : "invalid ATS payload");
    }
    return { candidates: atsPostingsToCandidates(parsed.postings), validator: cond.validator, notModified: false };
  }

  const baseUrl = String(c.url ?? "");
  const headers: Record<string, string> = { accept: "application/json, text/html;q=0.9", ...languageHeaders(c.acceptLanguage), ...resolveJsonHeaders(c.headers) };
  if (/^https:\/\/api\.github\.com\//.test(baseUrl)) {
    const token = credential("collectors", "GITHUB_TOKEN");
    if (token) headers.authorization = `Bearer ${token}`;
  }
  const embedded = c.mode === "html_json_key" || c.mode === "html_window_var";
  const method = String(c.method ?? "GET").toUpperCase();
  const pagination = (!embedded && method === "GET" && !c.bodyJson && c.pagination && typeof c.pagination === "object")
    ? (c.pagination as JsonPaginationConfig)
    : null;
  const maxPages = pagination ? Math.max(1, Math.min(MAX_PAGINATION_PAGES, Math.floor(Number(pagination.maxPages) || 1))) : 1;

  const paths = Array.isArray(c.itemsPath) ? c.itemsPath : [c.itemsPath || c.jsonKey || undefined];
  const mapData = (data: unknown): { items: unknown[]; mapped: Candidate[] } => {
    const items = paths.flatMap((path) => {
      let list = path ? getPath(data, path) : data;
      if (c.itemsObjectValues && list && typeof list === "object" && !Array.isArray(list)) list = Object.values(list);
      if (!Array.isArray(list)) throw new FetchError(notAnArray(data, list, path));
      return list;
    });
    const mapped: Candidate[] = [];
    for (const item of items) {
      if (c.requireBoolean && getPath(item, c.requireBoolean.path) !== c.requireBoolean.equals) continue;
      if (c.minNumeric && !(Number(getPath(item, c.minNumeric.path)) >= Number(c.minNumeric.min))) continue;
      const title = firstString(item, c.titlePaths);
      const linkedUrl = c.urlTemplate && renderTemplate(c.urlTemplate, item);
      const itemUrl = linkedUrl || (c.urlTemplateFallback && renderTemplate(c.urlTemplateFallback, item));
      if (!title || !itemUrl) continue;
      const externalId = c.externalIdPath ? getPath(item, c.externalIdPath) : null;
      const summary = firstString(item, c.summaryPaths);
      const summaryIsBody = !c.detail?.bodyUrlSuffix && c.summaryIsBody === true && !!summary;
      const date = toDate(getPath(item, c.publishedAtPath), c.publishedAtUnit, c.publishedAtUtcOffset);
      mapped.push({
        url: itemUrl,
        title: collapseWhitespace(stripTags(title)),
        author: firstString(item, c.authorPaths),
        ...date,
        ...(!linkedUrl && c.publishedAtForFallbackUrl === true && date.publishedAt ? { listingDatesOriginal: true } : {}),
        excerpt: summary ? collapseWhitespace(stripTags(summary)).slice(0, 2000) : null,
        bodyText: summaryIsBody ? stripTags(summary!) : null,
        bodyStatus: summaryIsBody ? "ok" : "pending",
        raw: { externalId: externalId ?? null },
      });
    }
    return { items, mapped };
  };

  let validator: ListingValidator | null = null;
  const out: Candidate[] = [];
  const seenUrls = new Set<string>();
  const seenPageUrls = new Set<string>();
  let totalItems = 0;
  let currentUrl = baseUrl;

  for (let page = 1; page <= maxPages; page++) {
    if (seenPageUrls.has(currentUrl)) break;
    seenPageUrls.add(currentUrl);
    let text: string;
    // A page that blocks our addresses can be read through Jina's rendered HTML, which keeps its scripts.
    if (embedded && currentUrl.startsWith(JINA_PREFIX)) {
      text = (await jinaRead(currentUrl.slice(JINA_PREFIX.length), { purpose: "source_listing", subject: `source:${source.id}`, format: "html", removeSelector: "style,svg", perRead: true })).markdown;
    } else if (!currentUrl.startsWith(JINA_PREFIX) && method === "GET" && !c.bodyJson && page === 1) {
      const cond = await fetchConditionalListing(currentUrl, source, headers, {
        force: opts.force,
        cursorKey: "listing",
        redirectPolicy: "same-origin",
        method,
        timeoutMs: 25_000,
      });
      validator = cond.validator;
      if (cond.notModified) return { candidates: [], validator, notModified: true };
      text = requireOk(cond.res).text();
    } else {
      text = requireOk(await fetchListing(currentUrl, {
        redirectPolicy: "same-origin",
        method: c.method ?? "GET",
        headers: c.bodyJson ? { ...headers, "content-type": "application/json" } : headers,
        body: c.bodyJson ? JSON.stringify(c.bodyJson) : undefined,
        timeoutMs: 25_000,
      })).text();
    }
    let data: unknown;
    if (embedded) data = embeddedJson(text, source);
    else {
      try {
        data = JSON.parse(text);
      } catch {
        throw new FetchError("response is not JSON");
      }
    }
    const { items, mapped } = mapData(data);
    totalItems += items.length;
    let addedOnPage = 0;
    for (const cand of mapped) {
      if (seenUrls.has(cand.url)) continue;
      seenUrls.add(cand.url);
      out.push(cand);
      addedOnPage += 1;
    }
    if (!pagination || page >= maxPages || items.length === 0 || addedOnPage === 0) break;
    const next = nextPageUrl(baseUrl, currentUrl, data, page, pagination);
    if (!next || seenPageUrls.has(next)) break;
    currentUrl = next;
  }

  if (totalItems > 0 && out.length === 0 && !c.requireBoolean && !c.minNumeric) throw new FetchError("no items mapped (check title/url paths)");
  return { candidates: out, validator, notModified: false };
}

export async function fetchJsonList(source: SourceRow): Promise<Candidate[]> {
  return (await readJsonList(source, { force: true })).candidates;
}
