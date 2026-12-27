// Public zero-auth ATS JSON connectors (Greenhouse, Lever, Ashby).
// Pure parsing + strict URL/slug validation; no raw fetch() calls, zero new dependencies.
import type { Candidate } from "./types.ts";

export type AtsProvider = "greenhouse" | "lever" | "ashby";

export const DEFAULT_ATS_MAX_BYTES = 8 * 1024 * 1024; // 8 MiB
export const DEFAULT_ATS_MAX_POSTINGS = 500;
const BOARD_SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/;

export interface AtsJobPosting {
  provider: AtsProvider;
  board: string;
  externalId: string;
  title: string;
  url: string;
  location: string | null;
  department: string | null;
  remote: boolean;
  publishedAt: Date | null;
  employmentType: string | null;
}

export interface AtsParseOptions {
  provider: AtsProvider;
  board: string;
  maxBytes?: number;
  maxPostings?: number;
}

export interface AtsParseResult {
  provider: AtsProvider;
  board: string;
  postings: AtsJobPosting[];
  totalSeen: number;
  truncated: boolean;
  duplicatesRemoved: number;
}

export function isValidBoardSlug(board: string): boolean {
  return BOARD_SLUG_RE.test(board) && !board.includes("..");
}

export function buildAtsFeedUrl(provider: AtsProvider, board: string): string {
  const clean = board.trim();
  if (!isValidBoardSlug(clean)) {
    throw new Error(`Invalid ${provider} board slug: "${board}"`);
  }
  const encoded = encodeURIComponent(clean);
  if (provider === "greenhouse") {
    return `https://boards-api.greenhouse.io/v1/boards/${encoded}/jobs`;
  }
  if (provider === "lever") {
    return `https://api.lever.co/v0/postings/${encoded}?mode=json`;
  }
  return `https://api.ashbyhq.com/posting-api/job-board/${encoded}`;
}

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function parseDateValue(raw: unknown): Date | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  if (typeof raw === "string" && raw.trim()) {
    const d = new Date(raw.trim());
    return Number.isFinite(d.getTime()) ? d : null;
  }
  return null;
}

function detectRemote(location: string | null, explicit?: boolean): boolean {
  if (explicit === true) return true;
  if (!location) return false;
  return /\b(remote|anywhere|distributed|worldwide|work from home|wfh)\b/i.test(location);
}

function parseGreenhouse(json: unknown, board: string): AtsJobPosting[] {
  const jobs = Array.isArray((json as { jobs?: unknown })?.jobs)
    ? ((json as { jobs: Array<Record<string, unknown>> }).jobs)
    : [];
  const out: AtsJobPosting[] = [];
  for (const job of jobs) {
    if (!job || typeof job !== "object") continue;
    const id = job.id !== undefined && job.id !== null ? String(job.id).trim() : "";
    const title = typeof job.title === "string" ? job.title.trim() : "";
    const url = safeHttpsUrl(job.absolute_url);
    if (!id || !title || !url) continue;
    const location = typeof (job.location as { name?: unknown } | undefined)?.name === "string"
      ? (job.location as { name: string }).name.trim() || null
      : null;
    const firstDept = Array.isArray(job.departments) && typeof (job.departments[0] as { name?: unknown })?.name === "string"
      ? (job.departments[0] as { name: string }).name.trim() || null
      : null;
    out.push({
      provider: "greenhouse",
      board,
      externalId: `greenhouse:${board}:${id}`,
      title,
      url,
      location,
      department: firstDept,
      remote: detectRemote(location),
      publishedAt: parseDateValue(job.updated_at ?? job.first_published),
      employmentType: null,
    });
  }
  return out;
}

function parseLever(json: unknown, board: string): AtsJobPosting[] {
  const jobs = Array.isArray(json) ? (json as Array<Record<string, unknown>>) : [];
  const out: AtsJobPosting[] = [];
  for (const job of jobs) {
    if (!job || typeof job !== "object") continue;
    const id = typeof job.id === "string" ? job.id.trim() : "";
    const title = typeof job.text === "string" ? job.text.trim() : "";
    const url = safeHttpsUrl(job.hostedUrl ?? job.applyUrl);
    if (!id || !title || !url) continue;
    const cats = (job.categories ?? {}) as Record<string, unknown>;
    const location = typeof cats.location === "string" ? cats.location.trim() || null : null;
    const department = typeof cats.department === "string"
      ? cats.department.trim() || null
      : typeof cats.team === "string" ? cats.team.trim() || null : null;
    const workplaceType = typeof job.workplaceType === "string" ? job.workplaceType.toLowerCase() : "";
    const employmentType = typeof cats.commitment === "string" ? cats.commitment.trim() || null : null;
    out.push({
      provider: "lever",
      board,
      externalId: `lever:${board}:${id}`,
      title,
      url,
      location,
      department,
      remote: detectRemote(location, workplaceType === "remote"),
      publishedAt: parseDateValue(job.createdAt),
      employmentType,
    });
  }
  return out;
}

function parseAshby(json: unknown, board: string): AtsJobPosting[] {
  const jobs = Array.isArray((json as { jobs?: unknown })?.jobs)
    ? ((json as { jobs: Array<Record<string, unknown>> }).jobs)
    : [];
  const out: AtsJobPosting[] = [];
  for (const job of jobs) {
    if (!job || typeof job !== "object") continue;
    const id = typeof job.id === "string" ? job.id.trim() : "";
    const title = typeof job.title === "string" ? job.title.trim() : "";
    const url = safeHttpsUrl(job.jobUrl ?? job.applyUrl);
    if (!id || !title || !url) continue;
    const location = typeof job.location === "string" ? job.location.trim() || null : null;
    const department = typeof job.department === "string"
      ? job.department.trim() || null
      : typeof job.team === "string" ? job.team.trim() || null : null;
    const employmentType = typeof job.employmentType === "string" ? job.employmentType.trim() || null : null;
    out.push({
      provider: "ashby",
      board,
      externalId: `ashby:${board}:${id}`,
      title,
      url,
      location,
      department,
      remote: detectRemote(location, job.isRemote === true),
      publishedAt: parseDateValue(job.publishedAt),
      employmentType,
    });
  }
  return out;
}

export function parseAtsJson(rawInput: string | unknown, opts: AtsParseOptions): AtsParseResult {
  const maxBytes = opts.maxBytes ?? DEFAULT_ATS_MAX_BYTES;
  const maxPostings = Math.max(0, Math.floor(opts.maxPostings ?? DEFAULT_ATS_MAX_POSTINGS));
  const cleanBoard = opts.board.trim();
  if (!isValidBoardSlug(cleanBoard)) {
    throw new Error(`Invalid ${opts.provider} board slug: "${opts.board}"`);
  }

  let parsed: unknown;
  if (typeof rawInput === "string") {
    if (Buffer.byteLength(rawInput, "utf8") > maxBytes) {
      throw new Error(`ATS payload exceeds maxBytes (${maxBytes})`);
    }
    parsed = JSON.parse(rawInput);
  } else {
    parsed = rawInput;
  }

  const rawPostings =
    opts.provider === "greenhouse" ? parseGreenhouse(parsed, cleanBoard)
      : opts.provider === "lever" ? parseLever(parsed, cleanBoard)
      : parseAshby(parsed, cleanBoard);

  const seen = new Set<string>();
  const deduped: AtsJobPosting[] = [];
  let duplicatesRemoved = 0;

  for (const posting of rawPostings) {
    const key = posting.externalId;
    if (seen.has(key)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(key);
    deduped.push(posting);
  }

  const truncated = deduped.length > maxPostings;
  const postings = truncated ? deduped.slice(0, maxPostings) : deduped;

  return {
    provider: opts.provider,
    board: cleanBoard,
    postings,
    totalSeen: rawPostings.length,
    truncated,
    duplicatesRemoved,
  };
}

export function atsPostingsToCandidates(postings: readonly AtsJobPosting[]): Candidate[] {
  return postings.map((p) => {
    const parts = [p.department, p.location, p.employmentType].filter(Boolean);
    const categories = ["hiring", p.provider, ...(p.remote ? ["remote"] : [])];
    return {
      url: p.url,
      title: p.title,
      publishedAt: p.publishedAt,
      publicationTime: p.publishedAt ? p.publishedAt.toISOString() : null,
      excerpt: parts.length > 0 ? parts.join(" · ") : null,
      identityKey: p.externalId,
      author: p.board,
      categories,
      raw: {
        atsProvider: p.provider,
        board: p.board,
        location: p.location,
        department: p.department,
        remote: p.remote,
        employmentType: p.employmentType,
      },
    };
  });
}
