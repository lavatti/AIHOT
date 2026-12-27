import { sql } from "@aihot/backend/db";

export const MAX_STARRED_IDS = 500;
export const MAX_READ_IDS = 5000;

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;

export interface ReaderStatePayload {
  starred: string[];
  read: string[];
  updatedAt: string;
}

/** Filters invalid/duplicate IDs and enforces a strict cap (preserving newest order). */
export function sanitizeIdList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!SAFE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Merges incoming client IDs with existing server IDs (newest client items first),
 * deduplicating and capping to `max`.
 */
export function mergeIdLists(existing: readonly string[], incoming: readonly string[], max: number): string[] {
  return sanitizeIdList([...incoming, ...existing], max);
}

export async function getReaderState(userSub: string): Promise<ReaderStatePayload> {
  const [row] = await sql<{ starred_ids: unknown; read_ids: unknown; updated_at: string }[]>`
    SELECT starred_ids, read_ids, updated_at::text AS updated_at
    FROM user_reader_state
    WHERE user_sub = ${userSub}
    LIMIT 1
  `;
  if (!row) {
    return { starred: [], read: [], updatedAt: new Date(0).toISOString() };
  }
  return {
    starred: sanitizeIdList(row.starred_ids, MAX_STARRED_IDS),
    read: sanitizeIdList(row.read_ids, MAX_READ_IDS),
    updatedAt: row.updated_at,
  };
}

export async function syncReaderState(
  userSub: string,
  incoming: { starred?: unknown; read?: unknown },
): Promise<ReaderStatePayload> {
  const cleanStarred = sanitizeIdList(incoming.starred ?? [], MAX_STARRED_IDS);
  const cleanRead = sanitizeIdList(incoming.read ?? [], MAX_READ_IDS);

  const [saved] = await sql<{ starred_ids: unknown; read_ids: unknown; updated_at: string }[]>`
    INSERT INTO user_reader_state (user_sub, starred_ids, read_ids, updated_at)
    VALUES (${userSub}, ${sql.json(cleanStarred)}, ${sql.json(cleanRead)}, now())
    ON CONFLICT (user_sub) DO UPDATE SET
      starred_ids = EXCLUDED.starred_ids,
      read_ids = EXCLUDED.read_ids,
      updated_at = now()
    RETURNING starred_ids, read_ids, updated_at::text AS updated_at
  `;

  if (!saved) {
    return { starred: cleanStarred, read: cleanRead, updatedAt: new Date().toISOString() };
  }

  return {
    starred: sanitizeIdList(saved.starred_ids, MAX_STARRED_IDS),
    read: sanitizeIdList(saved.read_ids, MAX_READ_IDS),
    updatedAt: saved.updated_at,
  };
}

export async function mergeAndSyncReaderState(
  userSub: string,
  incoming: { starred?: unknown; read?: unknown },
): Promise<ReaderStatePayload> {
  const current = await getReaderState(userSub);
  const nextStarred = mergeIdLists(current.starred, sanitizeIdList(incoming.starred, MAX_STARRED_IDS), MAX_STARRED_IDS);
  const nextRead = mergeIdLists(current.read, sanitizeIdList(incoming.read, MAX_READ_IDS), MAX_READ_IDS);
  return syncReaderState(userSub, { starred: nextStarred, read: nextRead });
}
