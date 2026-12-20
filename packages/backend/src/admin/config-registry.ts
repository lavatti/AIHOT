import type {
  ApprovalDiffEntry,
  ConfigPayload,
  ConfigSetRow,
  ConfigValidationReport,
  ConfigVersionRow,
  Timestamp,
} from "@aihot/contracts/admin";
import { CATEGORIES, ENTITIES } from "@aihot/industry/taxonomy";
import { sql, type Db } from "../db.ts";
import { notifyPublicCache } from "../lib/cache-notify.ts";
import { SITE } from "@aihot/site";
import { loadActiveConfig } from "../site/registry.ts";

export async function ensureDefaultConfigSet(db: Db = sql, configKey = "default"): Promise<ConfigSetRow> {
  await db`
    INSERT INTO config_sets (key, name, industry_slug)
    VALUES (${configKey}, ${SITE.name}, ${SITE.subject || "labour-lens"})
    ON CONFLICT (key) DO NOTHING
  `;
  const [row] = await db<ConfigSetRow[]>`
    SELECT id, key, name, industry_slug, active_version_id, updated_at
    FROM config_sets
    WHERE key = ${configKey}
    LIMIT 1
  `;
  return row;
}

export async function listConfigSetsAndVersions(configKey = "default"): Promise<{
  sets: ConfigSetRow[];
  versions: Array<Omit<ConfigVersionRow, "payload">>;
}> {
  const defaultSet = await ensureDefaultConfigSet(sql, configKey);
  const sets = await sql<ConfigSetRow[]>`
    SELECT id, key, name, industry_slug, active_version_id, updated_at
    FROM config_sets
    ORDER BY key ASC
  `;
  const versions = await sql<Array<Omit<ConfigVersionRow, "payload">>>`
    SELECT id, config_set_id, version_num, status, validation_report, created_by, approved_by, approval_id, published_at, created_at
    FROM config_versions
    WHERE config_set_id = ${defaultSet.id}
    ORDER BY version_num DESC
    LIMIT 50
  `;
  return { sets, versions };
}

export async function getConfigVersion(versionId: string): Promise<ConfigVersionRow | null> {
  const [row] = await sql<ConfigVersionRow[]>`
    SELECT id, config_set_id, version_num, status, payload, validation_report, created_by, approved_by, approval_id, published_at, created_at
    FROM config_versions
    WHERE id = ${versionId}
    LIMIT 1
  `;
  return row ?? null;
}

export async function createConfigDraft(input: {
  configKey?: string;
  payload?: ConfigPayload;
  createdBy: string;
}): Promise<ConfigVersionRow> {
  const configKey = input.configKey ?? "default";
  const basePayload = input.payload ?? (await loadActiveConfig(configKey)).payload;
  return sql.begin(async (tx) => {
    const set = await ensureDefaultConfigSet(tx, configKey);
    await tx`SELECT id FROM config_sets WHERE id = ${set.id} FOR UPDATE`;
    const [{ next_num }] = await tx<Array<{ next_num: number }>>`
      SELECT COALESCE(MAX(version_num), 0)::int + 1 AS next_num
      FROM config_versions
      WHERE config_set_id = ${set.id}
    `;
    const [created] = await tx<ConfigVersionRow[]>`
      INSERT INTO config_versions (config_set_id, version_num, status, payload, created_by)
      VALUES (${set.id}, ${next_num}, 'draft', ${tx.json(basePayload as never)}, ${input.createdBy})
      RETURNING id, config_set_id, version_num, status, payload, validation_report, created_by, approved_by, approval_id, published_at, created_at
    `;
    return created;
  });
}

export function validateConfigPayload(
  payload: ConfigPayload,
  existingArticleCategories: string[] = [],
): ConfigValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(payload.categories) || payload.categories.length === 0) {
    errors.push("categories must be a non-empty array");
  } else {
    const seenKeys = new Set<string>();
    for (const cat of payload.categories) {
      if (!cat.key || !/^[a-z0-9-]+$/.test(cat.key)) {
        errors.push(`Invalid category key: ${String(cat.key)}`);
      } else if (seenKeys.has(cat.key)) {
        errors.push(`Duplicate category key: ${cat.key}`);
      } else {
        seenKeys.add(cat.key);
      }
      if (!cat.label?.trim()) errors.push(`Category ${cat.key || "?"} requires a label`);
      if (!cat.section?.trim()) errors.push(`Category ${cat.key || "?"} requires a section`);
    }
    const requiredKeys = new Set<string>([
      ...CATEGORIES.map((c) => c.key),
      ...existingArticleCategories,
    ]);
    for (const reqKey of requiredKeys) {
      if (!seenKeys.has(reqKey)) {
        errors.push(`Cannot remove active category key '${reqKey}' referenced by core/articles`);
      }
    }
  }

  const sel = payload.selection;
  if (!sel || typeof sel !== "object") {
    errors.push("selection is required");
  } else {
    if (typeof sel.browseFloor !== "number" || sel.browseFloor < 0 || sel.browseFloor > 100) {
      errors.push("selection.browseFloor must be between 0 and 100");
    }
    if (typeof sel.understandFloor !== "number" || sel.understandFloor < 0 || sel.understandFloor > 100) {
      errors.push("selection.understandFloor must be between 0 and 100");
    }
    if (
      typeof sel.browseFloor === "number" &&
      typeof sel.understandFloor === "number" &&
      sel.browseFloor > sel.understandFloor
    ) {
      errors.push("selection.browseFloor must be <= selection.understandFloor");
    }
    for (const [tier, threshold] of Object.entries(sel.thresholds ?? {})) {
      if (typeof threshold !== "number" || threshold < 0 || threshold > 100) {
        errors.push(`selection.thresholds.${tier} must be between 0 and 100`);
      } else if (typeof sel.understandFloor === "number" && threshold < sel.understandFloor) {
        errors.push(`selection.thresholds.${tier} (${threshold}) must be >= understandFloor (${sel.understandFloor})`);
      }
    }
    for (const [cls, entry] of Object.entries(sel.classes ?? {})) {
      if (typeof entry?.threshold !== "number" || entry.threshold < 0 || entry.threshold > 100) {
        errors.push(`selection.classes.${cls}.threshold must be between 0 and 100`);
      }
    }
  }

  const tags = payload.tags;
  if (!tags || !Array.isArray(tags.categoryTags) || tags.categoryTags.length === 0) {
    errors.push("tags.categoryTags must be a non-empty array");
  } else {
    const allowedTags = new Set<string>([
      ...tags.categoryTags,
      ...(tags.topicTags ?? []),
      ...(tags.entityTags ?? []),
    ]);
    for (const [synonym, target] of Object.entries(tags.synonyms ?? {})) {
      if (!allowedTags.has(target)) {
        errors.push(`tags.synonyms['${synonym}'] points to unknown tag '${target}'`);
      }
    }
  }

  const topics = payload.topics;
  if (!topics || !Array.isArray(topics.groups) || !Array.isArray(topics.items)) {
    errors.push("topics.groups and topics.items must be arrays");
  } else {
    const groupKeys = new Set(topics.groups.map((g) => g.key));
    const entityIds = new Set(Object.keys(ENTITIES));
    const topicSlugs = new Set<string>();
    for (const item of topics.items) {
      if (!item.slug || !/^[a-z0-9-]+$/.test(item.slug)) {
        errors.push(`Invalid topic slug: ${String(item.slug)}`);
      } else if (topicSlugs.has(item.slug)) {
        errors.push(`Duplicate topic slug: ${item.slug}`);
      } else {
        topicSlugs.add(item.slug);
      }
      if (!groupKeys.has(item.group)) {
        errors.push(`Topic '${item.slug}' references unknown group '${item.group}'`);
      }
      if (item.entityId && !entityIds.has(item.entityId)) {
        warnings.push(`Topic '${item.slug}' references unknown entityId '${item.entityId}'`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    checkedAt: new Date().toISOString() as Timestamp,
  };
}

export async function validateConfigVersion(versionId: string): Promise<ConfigVersionRow> {
  const version = await getConfigVersion(versionId);
  if (!version) throw new Error(`Config version ${versionId} not found`);
  if (version.status === "published" || version.status === "archived") {
    throw new Error(`Cannot validate config version in status '${version.status}'`);
  }
  const articleCategories = await sql<Array<{ category: string }>>`
    SELECT DISTINCT category FROM articles WHERE category IS NOT NULL
  `.then((rows) => rows.map((r) => r.category)).catch(() => [] as string[]);
  const report = validateConfigPayload(version.payload, articleCategories);
  const nextStatus = report.valid ? "validated" : "draft";
  const [updated] = await sql<ConfigVersionRow[]>`
    UPDATE config_versions
    SET validation_report = ${sql.json(report as never)},
        status = ${nextStatus}
    WHERE id = ${versionId}
    RETURNING id, config_set_id, version_num, status, payload, validation_report, created_by, approved_by, approval_id, published_at, created_at
  `;
  return updated;
}

export function buildConfigDiff(before: ConfigPayload, after: ConfigPayload): {
  diff: ApprovalDiffEntry[];
  warnings: string[];
} {
  const diff: ApprovalDiffEntry[] = [];
  const warnings: string[] = [];

  if (JSON.stringify(before.categories) !== JSON.stringify(after.categories)) {
    diff.push({
      path: "categories",
      op: "replace",
      before: before.categories.map((c) => ({ key: c.key, label: c.label })),
      after: after.categories.map((c) => ({ key: c.key, label: c.label })),
    });
  }
  if (JSON.stringify(before.selection) !== JSON.stringify(after.selection)) {
    diff.push({
      path: "selection",
      op: "replace",
      before: before.selection,
      after: after.selection,
    });
    for (const [tier, nextVal] of Object.entries(after.selection.thresholds ?? {})) {
      const prevVal = before.selection.thresholds?.[tier];
      if (typeof prevVal === "number" && Math.abs(nextVal - prevVal) > 10) {
        warnings.push(`Threshold '${tier}' shifted by ${nextVal - prevVal} points (${prevVal} -> ${nextVal})`);
      }
    }
  }
  if (JSON.stringify(before.tags) !== JSON.stringify(after.tags)) {
    diff.push({
      path: "tags",
      op: "replace",
      before: {
        categoryTags: before.tags.categoryTags.length,
        topicTags: before.tags.topicTags.length,
        entityTags: before.tags.entityTags.length,
        synonyms: Object.keys(before.tags.synonyms).length,
      },
      after: {
        categoryTags: after.tags.categoryTags.length,
        topicTags: after.tags.topicTags.length,
        entityTags: after.tags.entityTags.length,
        synonyms: Object.keys(after.tags.synonyms).length,
      },
    });
  }
  if (JSON.stringify(before.topics) !== JSON.stringify(after.topics)) {
    diff.push({
      path: "topics",
      op: "replace",
      before: before.topics.items.map((t) => t.slug),
      after: after.topics.items.map((t) => t.slug),
    });
  }
  if (diff.length === 0) {
    diff.push({ path: "payload", op: "replace", before: "no-op", after: "no-op" });
  }
  return { diff, warnings };
}

export async function publishConfigVersion(
  versionId: string,
  approvedBy: string,
  approvalId: string | null,
  tx: Db,
): Promise<ConfigVersionRow> {
  const [target] = await tx<ConfigVersionRow[]>`
    SELECT id, config_set_id, version_num, status, payload, validation_report, created_by, approved_by, approval_id, published_at, created_at
    FROM config_versions
    WHERE id = ${versionId}
    FOR UPDATE
  `;
  if (!target) throw new Error(`Config version ${versionId} not found`);
  if (target.status !== "validated") {
    throw new Error(`Config version ${versionId} must be 'validated' before publishing (current: '${target.status}')`);
  }
  const [published] = await tx<ConfigVersionRow[]>`
    UPDATE config_versions
    SET status = 'published',
        approved_by = ${approvedBy},
        approval_id = ${approvalId},
        published_at = now()
    WHERE id = ${versionId}
    RETURNING id, config_set_id, version_num, status, payload, validation_report, created_by, approved_by, approval_id, published_at, created_at
  `;
  await tx`
    UPDATE config_sets
    SET active_version_id = ${versionId},
        updated_at = now()
    WHERE id = ${target.config_set_id}
  `;
  await notifyPublicCache("config", tx);
  return published;
}

export async function rollbackConfigVersion(
  versionId: string,
  tx: Db,
): Promise<ConfigVersionRow> {
  const [target] = await tx<ConfigVersionRow[]>`
    SELECT id, config_set_id, version_num, status, payload, validation_report, created_by, approved_by, approval_id, published_at, created_at
    FROM config_versions
    WHERE id = ${versionId}
    FOR UPDATE
  `;
  if (!target) throw new Error(`Config version ${versionId} not found`);
  if (target.status !== "published") {
    throw new Error(`Rollback target ${versionId} must be an earlier 'published' version (current: '${target.status}')`);
  }
  await tx`
    UPDATE config_sets
    SET active_version_id = ${versionId},
        updated_at = now()
    WHERE id = ${target.config_set_id}
  `;
  await notifyPublicCache("config", tx);
  return target;
}
