import { SELECTION } from "@aihot/industry/selection";
import { SITE } from "@aihot/site";
import type { AdminApprovalEvidence, AdminApprovalResourceUrl, AdminSourcePreview, BeforeJson } from "@aihot/contracts/admin";
import { assertPublicUrl } from "../lib/url.ts";
import { TOPICS } from "../publication/topics.ts";

const UNSAFE_CONTENT_RE = /\b(porn|xxx|nsfw|onlyfans|escort|casino|gambling|betting|viagra|cialis|crypto\s*airdrop)\b/i;

const EXTRA_DOMAIN_TERMS = [
  "labour", "labor", "workforce", "hiring", "layoff", "layoffs", "job", "jobs",
  "salary", "wage", "wages", "compensation", "pay", "remote", "hybrid", "rto",
  "employment", "unemployment", "recruiting", "recruitment", "hr", "talent",
  "reskilling", "upskilling", "skills", "union", "workplace", "career", "payroll",
];

function buildDomainKeywords(): Array<{ slug: string; terms: string[] }> {
  return TOPICS.map((t) => {
    const raw = [
      t.slug.replace(/-/g, " "),
      t.name,
      ...(t.tags ?? []),
      ...(t.definition ? t.definition.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4) : []),
    ];
    return {
      slug: t.slug,
      terms: [...new Set(raw.map((s) => s.toLowerCase()).filter(Boolean))],
    };
  });
}

const DOMAIN_TOPICS = buildDomainKeywords();

export function extractSourceUrl(config: unknown): string | null {
  if (!config || typeof config !== "object") return null;
  const c = config as Record<string, unknown>;
  for (const k of ["feedUrl", "url", "baseUrl"]) {
    const v = c[k];
    if (typeof v === "string" && /^https?:\/\//i.test(v.trim())) return v.trim();
  }
  return null;
}

export async function buildSourceApprovalEvidence(
  source: {
    id: string;
    kind?: string;
    config?: unknown;
    tier?: string;
    selection_class?: string | null;
    participation_mode?: string | null;
    interval_minutes?: number | null;
  },
  isExisting: boolean,
  previewFn: () => Promise<BeforeJson<AdminSourcePreview> | null>,
): Promise<{
  resourceUrls: AdminApprovalResourceUrl[];
  evidence: AdminApprovalEvidence;
  warnings: string[];
  riskLevel?: string;
}> {
  const warnings: string[] = [];
  const resourceUrls: AdminApprovalResourceUrl[] = [];
  const targetUrl = extractSourceUrl(source.config);
  if (targetUrl) {
    resourceUrls.push({ label: "Source Feed / URL", url: targetUrl, external: true });
  }
  if (isExisting) {
    resourceUrls.push({ label: "Admin Source", url: `/admin/sources/${encodeURIComponent(source.id)}`, external: false });
  }

  const safetyChecks: Array<{ label: string; ok: boolean; detail: string }> = [];
  let urlUnsafe = false;
  if (targetUrl) {
    try {
      await assertPublicUrl(targetUrl);
      safetyChecks.push({ label: "URL / SSRF", ok: true, detail: "Public HTTP(S) URL" });
    } catch (e) {
      urlUnsafe = true;
      const msg = e instanceof Error ? e.message : String(e);
      safetyChecks.push({ label: "URL / SSRF", ok: false, detail: msg });
      warnings.push(`URL check warning: ${msg}`);
    }
  }

  const tier = source.tier ?? "T2";
  const threshold = (SELECTION.thresholds as Record<string, number>)[tier] ?? SELECTION.thresholds.T2;
  const selectionClass = source.selection_class ?? undefined;
  const weights = {
    tier,
    threshold,
    ...(selectionClass ? { selectionClass } : {}),
    ...(source.participation_mode ? { participationMode: source.participation_mode } : {}),
  };

  let previewCount: number | undefined;
  let previewError: string | undefined;
  let sample: Array<{ title: string; url: string; publishedAt?: string | null }> = [];
  let matchedItems = 0;
  const matchedTopicsSet = new Set<string>();
  let unsafeHit = false;

  if (urlUnsafe) {
    previewError = "Skipped preview: URL failed public SSRF safety check.";
  } else {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const preview = await Promise.race([
        previewFn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Preview timed out (4s)")), 4000);
        }),
      ]);
      const items = Array.isArray(preview?.items) ? preview.items : [];
      previewCount = items.length;
      sample = items.slice(0, 5).map((item) => ({
        title: String(item.title ?? "").slice(0, 160),
        url: String(item.url ?? ""),
        publishedAt: item.publishedAt ? String(item.publishedAt) : null,
      }));

      for (const item of items.slice(0, 15)) {
        const text = `${item.title ?? ""} ${item.excerpt ?? ""}`.toLowerCase();
        if (UNSAFE_CONTENT_RE.test(text)) unsafeHit = true;
        let itemMatched = false;
        for (const topic of DOMAIN_TOPICS) {
          if (topic.terms.some((term) => text.includes(term))) {
            matchedTopicsSet.add(topic.slug);
            itemMatched = true;
          }
        }
        if (!itemMatched && EXTRA_DOMAIN_TERMS.some((term) => text.includes(term))) {
          itemMatched = true;
        }
        if (itemMatched) matchedItems++;
      }

      if (previewCount === 0) {
        warnings.push("Preview returned 0 items.");
      } else if (matchedItems === 0) {
        warnings.push(`0 preview items matched ${SITE.name} domain topics/keywords — verify relevance manually.`);
      }
      if (unsafeHit) {
        safetyChecks.push({ label: "Content Safety", ok: false, detail: "Flagged suspicious/NSFW/spam terms in preview" });
        warnings.push("CRITICAL: Preview items matched unsafe/NSFW/spam filter!");
      } else {
        safetyChecks.push({ label: "Content Safety", ok: true, detail: "No unsafe/NSFW/spam terms in preview" });
      }
    } catch (e) {
      previewError = e instanceof Error ? e.message : String(e);
      warnings.push(`Preview failed: ${previewError}`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const totalChecked = Math.min(previewCount ?? 0, 15);
  const relevance = previewCount !== undefined
    ? {
        matchedTopics: [...matchedTopicsSet],
        matchedItems,
        totalPreview: totalChecked,
        scorePercent: totalChecked > 0 ? Math.round((matchedItems / totalChecked) * 100) : 0,
      }
    : undefined;

  return {
    resourceUrls,
    evidence: {
      previewCount,
      previewError,
      sample,
      safetyChecks,
      weights,
      relevance,
    },
    warnings,
    ...(unsafeHit ? { riskLevel: "high" } : {}),
  };
}
