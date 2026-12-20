import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SITE } from "@aihot/site";

export type UpdateInfo =
  | { status: "update-available"; sha: string; url: string }
  | { status: "latest"; sha: string };

const CACHE_TTL_MS = 10 * 60 * 1000;
const UPSTREAM_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 1500;

let cached: { key: string; at: number; value: UpdateInfo | null } | null = null;
let upstreamCached: { key: string; at: number; value: UpdateInfo | null } | null = null;

/** Extracts `owner/repo` from a GitHub URL or `owner/repo` slug. */
export function parseGithubRepo(githubUrl: string | null | undefined): string | null {
  if (!githubUrl) return null;
  const trimmed = githubUrl.trim();
  const urlMatch = /^https?:\/\/github\.com\/([^/]+\/[^/#?]+?)(?:\.git)?\/?$/i.exec(trimmed);
  if (urlMatch) return urlMatch[1]!;
  return /^[^/\s]+\/[^/\s]+$/.test(trimmed) ? trimmed : null;
}

export function resetUpdateCheckCache(): void {
  cached = null;
  upstreamCached = null;
}

/** Reads the committed `.aihot-upstream-base` SHA file when present. */
export function resolveUpstreamBaseSha(cwd = process.cwd()): string | null {
  for (const candidate of [resolve(cwd, ".aihot-upstream-base"), resolve(cwd, "../../.aihot-upstream-base")]) {
    if (!existsSync(candidate)) continue;
    const sha = readFileSync(candidate, "utf8").trim().toLowerCase();
    if (/^[0-9a-f]{7,40}$/.test(sha)) return sha;
  }
  return null;
}

/**
 * Checks whether `upstream` (`KKKKhazix/AIHOT@main` by default) has newer commits than `.aihot-upstream-base`.
 * Cached for 6 hours; only invoked on Admin routes so public traffic never triggers GitHub API requests.
 */
export async function checkUpstreamUpdate(opts?: {
  baseSha?: string | null;
  repo?: string | null;
  branch?: string;
  fetchImpl?: typeof fetch;
  now?: number;
  enabled?: boolean;
}): Promise<UpdateInfo | null> {
  const baseSha = opts?.baseSha !== undefined ? opts.baseSha : resolveUpstreamBaseSha();
  if (!baseSha) return null;
  const enabled = opts?.enabled ?? (process.env.NODE_ENV === "production" || Boolean(process.env.AIHOT_UPSTREAM_BRANCH));
  if (!enabled) return null;

  const repo = opts?.repo !== undefined
    ? parseGithubRepo(opts.repo)
    : parseGithubRepo(process.env.AIHOT_UPSTREAM_REPO) ?? "KKKKhazix/AIHOT";
  const branch = opts?.branch ?? (process.env.AIHOT_UPSTREAM_BRANCH?.trim() || "main");
  if (!repo || !branch) return null;

  const shortBase = baseSha.trim().slice(0, 7).toLowerCase();
  const key = `${repo}@${branch}:${shortBase}`;
  const now = opts?.now ?? Date.now();
  if (upstreamCached && upstreamCached.key === key && now - upstreamCached.at < UPSTREAM_CACHE_TTL_MS) {
    return upstreamCached.value;
  }

  const fetchFn = opts?.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`, {
      headers: { Accept: "application/vnd.github.sha", "User-Agent": SITE.crawlerName },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      upstreamCached = { key, at: now, value: null };
      return null;
    }
    const remoteSha = (await res.text()).trim().toLowerCase();
    const shortRemote = remoteSha.slice(0, 7);
    let value: UpdateInfo | null = null;
    if (/^[0-9a-f]{7,40}$/.test(remoteSha)) {
      value = shortRemote === shortBase
        ? { status: "latest", sha: shortRemote }
        : { status: "update-available", sha: shortRemote, url: `https://github.com/${repo}/commit/${remoteSha}` };
    }
    upstreamCached = { key, at: now, value };
    return value;
  } catch {
    upstreamCached = { key, at: now, value: null };
    return null;
  }
}

/**
 * Checks whether a newer commit exists on the configured GitHub branch compared to `currentSha`.
 * Cached for 10 minutes; returns `null` when `currentSha` is unknown, up-to-date, or unreachable.
 */
export async function checkAvailableUpdate(
  currentSha: string,
  opts?: {
    repo?: string | null;
    branch?: string;
    fetchImpl?: typeof fetch;
    now?: number;
    enabled?: boolean;
  },
): Promise<UpdateInfo | null> {
  if (!currentSha || currentSha === "unknown") return null;
  const enabled = opts?.enabled ?? (process.env.NODE_ENV === "production" || Boolean(process.env.AIHOT_UPDATE_BRANCH));
  if (!enabled) return null;

  const repo = opts?.repo !== undefined
    ? parseGithubRepo(opts.repo)
    : parseGithubRepo(process.env.AIHOT_UPDATE_REPO) ?? parseGithubRepo(SITE.github);
  const branch = opts?.branch ?? (process.env.AIHOT_UPDATE_BRANCH?.trim() || "test-server");
  if (!repo || !branch) return null;

  const shortCurrent = currentSha.trim().slice(0, 7).toLowerCase();
  const key = `${repo}@${branch}:${shortCurrent}`;
  const now = opts?.now ?? Date.now();
  if (cached && cached.key === key && now - cached.at < CACHE_TTL_MS) {
    return cached.value;
  }

  const fetchFn = opts?.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`, {
      headers: { Accept: "application/vnd.github.sha", "User-Agent": SITE.crawlerName },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      cached = { key, at: now, value: null };
      return null;
    }
    const remoteSha = (await res.text()).trim().toLowerCase();
    const shortRemote = remoteSha.slice(0, 7);
    let value: UpdateInfo | null = null;
    if (/^[0-9a-f]{7,40}$/.test(remoteSha)) {
      value = shortRemote === shortCurrent
        ? { status: "latest", sha: shortRemote }
        : { status: "update-available", sha: shortRemote, url: `https://github.com/${repo}/commit/${remoteSha}` };
    }
    cached = { key, at: now, value };
    return value;
  } catch {
    cached = { key, at: now, value: null };
    return null;
  }
}
