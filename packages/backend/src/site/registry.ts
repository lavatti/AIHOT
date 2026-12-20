import { readFileSync } from "node:fs";
import path from "node:path";
import type { ConfigPayload } from "@aihot/contracts/admin";
import { SELECTION } from "@aihot/industry/selection";
import {
  CATEGORIES,
  CATEGORY_TAGS,
  ENTITY_TAGS,
  TAG_DISPLAY,
  TAG_SYNONYMS,
  TOPIC_TAGS,
} from "@aihot/industry/taxonomy";
import { sql } from "../db.ts";
import { isCacheNotifyConnected, registerLocalCacheInvalidator } from "../lib/cache-notify.ts";
import { REPO_ROOT } from "../config.ts";

export interface ResolvedConfig {
  source: "db" | "static";
  configKey: string;
  versionId: string | null;
  versionNum: number | null;
  payload: ConfigPayload;
}

interface CacheEntry {
  resolved: ResolvedConfig;
  loadedAt: number;
}

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, CacheEntry>();

let staticPayloadCache: ConfigPayload | null = null;

export function getStaticConfigPayload(): ConfigPayload {
  if (staticPayloadCache) return staticPayloadCache;
  const topicsFile = JSON.parse(readFileSync(path.join(REPO_ROOT, "industry/topics.json"), "utf8")) as {
    groups: ConfigPayload["topics"]["groups"];
    topics: ConfigPayload["topics"]["items"];
  };
  staticPayloadCache = {
    categories: CATEGORIES.map((c) => ({ ...c })),
    tags: {
      categoryTags: [...CATEGORY_TAGS],
      topicTags: [...TOPIC_TAGS],
      entityTags: [...ENTITY_TAGS],
      synonyms: { ...TAG_SYNONYMS },
      display: { ...TAG_DISPLAY },
    },
    selection: {
      thresholds: { ...SELECTION.thresholds },
      classes: Object.fromEntries(Object.entries(SELECTION.classes).map(([k, v]) => [k, { ...v }])),
      understandFloor: SELECTION.understandFloor,
      browseFloor: SELECTION.browseFloor,
    },
    topics: {
      groups: topicsFile.groups.map((g) => ({ ...g })),
      items: topicsFile.topics.map((t) => ({ ...t })),
    },
  };
  return staticPayloadCache;
}

function staticResolved(configKey: string): ResolvedConfig {
  return {
    source: "static",
    configKey,
    versionId: null,
    versionNum: null,
    payload: getStaticConfigPayload(),
  };
}

export function invalidateConfigCache(configKey?: string): void {
  if (configKey) cache.delete(configKey);
  else cache.clear();
}

registerLocalCacheInvalidator((scope) => {
  if (scope === "config" || scope === "all") invalidateConfigCache();
});

export async function loadActiveConfig(configKey = "default"): Promise<ResolvedConfig> {
  const existing = cache.get(configKey);
  if (existing) {
    if (isCacheNotifyConnected() || Date.now() - existing.loadedAt < CACHE_TTL_MS) {
      return existing.resolved;
    }
  }
  try {
    const [row] = await sql<Array<{
      version_id: string;
      version_num: number;
      payload: ConfigPayload;
    }>>`
      SELECT cv.id AS version_id, cv.version_num, cv.payload
      FROM config_sets cs
      JOIN config_versions cv ON cv.id = cs.active_version_id
      WHERE cs.key = ${configKey}
        AND cv.status = 'published'
      LIMIT 1
    `;
    const resolved: ResolvedConfig = row
      ? {
          source: "db",
          configKey,
          versionId: row.version_id,
          versionNum: row.version_num,
          payload: row.payload,
        }
      : staticResolved(configKey);
    cache.set(configKey, { resolved, loadedAt: Date.now() });
    return resolved;
  } catch {
    return staticResolved(configKey);
  }
}

export function getActiveConfigSync(configKey = "default"): ResolvedConfig {
  return cache.get(configKey)?.resolved ?? staticResolved(configKey);
}

export function getActiveTaxonomy(configKey = "default") {
  const active = getActiveConfigSync(configKey);
  return {
    categories: active.payload.categories,
    tags: active.payload.tags,
  };
}

export function getActiveSelection(configKey = "default") {
  return getActiveConfigSync(configKey).payload.selection;
}

export function getActiveTopics(configKey = "default") {
  return getActiveConfigSync(configKey).payload.topics;
}

export function exportConfigPayloadJson(payload: ConfigPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function parseConfigPayloadJson(raw: string): ConfigPayload {
  const parsed = JSON.parse(raw) as Partial<ConfigPayload>;
  if (!parsed || typeof parsed !== "object") throw new Error("Config payload must be a JSON object");
  if (!Array.isArray(parsed.categories)) throw new Error("Config payload requires categories[]");
  if (!parsed.tags || typeof parsed.tags !== "object") throw new Error("Config payload requires tags");
  if (!parsed.selection || typeof parsed.selection !== "object") throw new Error("Config payload requires selection");
  if (!parsed.topics || typeof parsed.topics !== "object") throw new Error("Config payload requires topics");
  return parsed as ConfigPayload;
}
