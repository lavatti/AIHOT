import { SITE } from "@aihot/site";

export type UpdateInfo =
  | { status: "update-available"; sha: string; url: string }
  | { status: "latest"; sha: string };

const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 1500;

let cached: { key: string; at: number; value: UpdateInfo | null } | null = null;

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
