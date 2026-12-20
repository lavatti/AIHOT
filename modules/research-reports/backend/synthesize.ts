import { createHash } from "node:crypto";

export interface EvidenceIndexItem {
  slug: string;
  name: string;
  value: number;
  delta_7d: number;
  sample_size: number;
}

export interface EvidenceCountryItem {
  code: string;
  name_en: string;
  name_zh: string;
  article_count: number;
  avg_score: number;
}

export interface EvidencePublicationItem {
  id: string;
  title_en: string;
  title_zh: string;
  summary_en: string;
  summary_zh: string;
  source_name: string;
  url: string | null;
  score: number;
  timeline_at: string;
}

export interface ReportCitation {
  citation_key: string;
  source_type: "labor_index" | "country_signal" | "publication";
  source_ref: string;
  title: string;
  source_name: string;
  url: string | null;
  published_at: string | null;
  excerpt: string | null;
}

export interface EvidencePack {
  periodStart: string;
  periodEnd: string;
  indices: EvidenceIndexItem[];
  countries: EvidenceCountryItem[];
  publications: EvidencePublicationItem[];
  citations: ReportCitation[];
  inputsHash: string;
}

export interface ReportKpi {
  label: string;
  value: string;
  delta?: string;
}

export interface ReportTakeaway {
  text: string;
  citation_keys: string[];
}

export interface ReportSection {
  heading: string;
  paragraphs: string[];
}

export interface ResearchReportBody {
  kpis: ReportKpi[];
  key_takeaways: ReportTakeaway[];
  sections: ReportSection[];
  methodology: string;
  limitations: string;
}

export interface SynthesizedReportPayload {
  title_en: string;
  title_zh: string;
  summary_en: string;
  summary_zh: string;
  body_en: ResearchReportBody;
  body_zh: ResearchReportBody;
  linkedin_post_en: string;
  linkedin_post_zh: string;
  generation_mode: "deterministic" | "llm_grounded" | "llm_fallback";
}

/**
 * Computes a deterministic SHA-256 hash over the collected evidence window.
 */
export function computeInputsHash(
  periodStart: string,
  periodEnd: string,
  indices: EvidenceIndexItem[],
  countries: EvidenceCountryItem[],
  publications: EvidencePublicationItem[],
): string {
  const canonical = JSON.stringify({
    periodStart,
    periodEnd,
    indices: [...indices].sort((a, b) => a.slug.localeCompare(b.slug)),
    countries: [...countries].sort((a, b) => a.code.localeCompare(b.code)),
    publications: [...publications].sort((a, b) => a.id.localeCompare(b.id)).map((p) => ({
      id: p.id,
      score: p.score,
      timeline_at: p.timeline_at,
    })),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Builds deterministic citations (`C1..Cn`) from the collected indices, countries, and publications.
 */
export function buildCitationsFromEvidence(
  indices: EvidenceIndexItem[],
  countries: EvidenceCountryItem[],
  publications: EvidencePublicationItem[],
): ReportCitation[] {
  const citations: ReportCitation[] = [];
  let seq = 1;
  for (const idx of indices) {
    citations.push({
      citation_key: `C${seq++}`,
      source_type: "labor_index",
      source_ref: idx.slug,
      title: `${idx.name}: ${idx.value.toFixed(1)}/100 (7d ${idx.delta_7d >= 0 ? "+" : ""}${idx.delta_7d.toFixed(1)})`,
      source_name: "LabourLens Market Indices",
      url: `/indices/${idx.slug}`,
      published_at: null,
      excerpt: `Sample size: ${idx.sample_size} signals`,
    });
  }
  for (const c of countries.slice(0, 5)) {
    citations.push({
      citation_key: `C${seq++}`,
      source_type: "country_signal",
      source_ref: c.code,
      title: `${c.name_en} (${c.code}): ${c.article_count} signals (avg score ${c.avg_score.toFixed(1)})`,
      source_name: "LabourLens Country Intelligence",
      url: `/countries/${c.code}`,
      published_at: null,
      excerpt: `${c.article_count} tracked labour-market signals`,
    });
  }
  for (const p of publications.slice(0, 12)) {
    citations.push({
      citation_key: `C${seq++}`,
      source_type: "publication",
      source_ref: String(p.id),
      title: p.title_en || p.title_zh,
      source_name: p.source_name,
      url: p.url,
      published_at: p.timeline_at,
      excerpt: (p.summary_en || p.summary_zh || "").slice(0, 240) || null,
    });
  }
  return citations;
}

const CITATION_TOKEN_RE = /\[(C\d+)\]/g;

/**
 * Validates that every `[C#]` citation token in a report body exists in `validKeys`
 * and every key takeaway includes at least one verified citation.
 */
export function validateGroundedCitations(
  body: ResearchReportBody,
  validKeys: ReadonlySet<string>,
): { valid: boolean; unknownKeys: string[]; uncitedTakeaways: number[] } {
  const unknown = new Set<string>();
  const uncitedTakeaways: number[] = [];

  const scan = (text: string): string[] => {
    const found: string[] = [];
    for (const m of text.matchAll(CITATION_TOKEN_RE)) {
      const key = m[1]!;
      found.push(key);
      if (!validKeys.has(key)) unknown.add(key);
    }
    return found;
  };

  body.key_takeaways.forEach((item, idx) => {
    const inText = scan(item.text);
    const validExplicit = item.citation_keys.filter((k) => validKeys.has(k));
    for (const k of item.citation_keys) {
      if (!validKeys.has(k)) unknown.add(k);
    }
    if (inText.length === 0 && validExplicit.length === 0) {
      uncitedTakeaways.push(idx);
    }
  });

  for (const sec of body.sections) {
    for (const p of sec.paragraphs) scan(p);
  }

  return {
    valid: unknown.size === 0 && uncitedTakeaways.length === 0,
    unknownKeys: [...unknown],
    uncitedTakeaways,
  };
}

function citationFor(citations: ReportCitation[], type: ReportCitation["source_type"], ref: string): string {
  return citations.find((c) => c.source_type === type && c.source_ref === ref)?.citation_key ?? "C1";
}

/**
 * Builds a complete, grounded research report deterministically without requiring an LLM.
 */
export function buildDeterministicReport(pack: EvidencePack): SynthesizedReportPayload {
  const { periodStart, periodEnd, indices, countries, publications, citations } = pack;
  const topIdx = indices[0];
  const topCountry = countries[0];
  const topPub = publications[0];

  const kpisEn: ReportKpi[] = [
    ...(topIdx ? [{ label: topIdx.name, value: `${topIdx.value.toFixed(1)}/100`, delta: `${topIdx.delta_7d >= 0 ? "+" : ""}${topIdx.delta_7d.toFixed(1)} (7d)` }] : []),
    ...(topCountry ? [{ label: `Top Market (${topCountry.name_en})`, value: `${topCountry.article_count} signals`, delta: `avg ${topCountry.avg_score.toFixed(0)}` }] : []),
    { label: "Verified Publications", value: String(publications.length) },
    { label: "Grounded Citations", value: String(citations.length) },
  ];

  const kpisZh: ReportKpi[] = [
    ...(topIdx ? [{ label: topIdx.name, value: `${topIdx.value.toFixed(1)}/100`, delta: `${topIdx.delta_7d >= 0 ? "+" : ""}${topIdx.delta_7d.toFixed(1)} (7天)` }] : []),
    ...(topCountry ? [{ label: `活跃市场 (${topCountry.name_zh})`, value: `${topCountry.article_count} 条信号`, delta: `均分 ${topCountry.avg_score.toFixed(0)}` }] : []),
    { label: "核验报道数", value: String(publications.length) },
    { label: "核验引文数", value: String(citations.length) },
  ];

  const takeawaysEn: ReportTakeaway[] = [];
  const takeawaysZh: ReportTakeaway[] = [];

  for (const idx of indices.slice(0, 2)) {
    const ck = citationFor(citations, "labor_index", idx.slug);
    const dirEn = idx.delta_7d >= 0 ? "up" : "down";
    const dirZh = idx.delta_7d >= 0 ? "上升" : "下降";
    takeawaysEn.push({
      text: `${idx.name} stands at ${idx.value.toFixed(1)}/100 (${dirEn} ${Math.abs(idx.delta_7d).toFixed(1)} pts over 7d across ${idx.sample_size} signals) [${ck}].`,
      citation_keys: [ck],
    });
    takeawaysZh.push({
      text: `${idx.name} 当前为 ${idx.value.toFixed(1)}/100（7 天${dirZh} ${Math.abs(idx.delta_7d).toFixed(1)} 点，样本 ${idx.sample_size} 条）[${ck}]。`,
      citation_keys: [ck],
    });
  }

  if (topCountry) {
    const ck = citationFor(citations, "country_signal", topCountry.code);
    takeawaysEn.push({
      text: `${topCountry.name_en} leads regional coverage with ${topCountry.article_count} labour-market signals (avg relevance ${topCountry.avg_score.toFixed(1)}) [${ck}].`,
      citation_keys: [ck],
    });
    takeawaysZh.push({
      text: `${topCountry.name_zh} 信号最为活跃，共追踪 ${topCountry.article_count} 条劳动力市场动态（平均评分 ${topCountry.avg_score.toFixed(1)}）[${ck}]。`,
      citation_keys: [ck],
    });
  }

  if (topPub) {
    const ck = citationFor(citations, "publication", String(topPub.id));
    takeawaysEn.push({
      text: `Top-ranked development: ${topPub.title_en || topPub.title_zh} (${topPub.source_name}) [${ck}].`,
      citation_keys: [ck],
    });
    takeawaysZh.push({
      text: `本周重点动态：${topPub.title_zh || topPub.title_en}（${topPub.source_name}）[${ck}]。`,
      citation_keys: [ck],
    });
  }

  if (takeawaysEn.length === 0) {
    takeawaysEn.push({
      text: `No labour-market signals exceeded the publication threshold for ${periodStart} to ${periodEnd}; monitoring remains active.`,
      citation_keys: [],
    });
    takeawaysZh.push({
      text: `${periodStart} 至 ${periodEnd} 期间暂无达到发布阈值的信号，系统持续监测中。`,
      citation_keys: [],
    });
  }

  const indexParagraphsEn = indices.map((idx) => {
    const ck = citationFor(citations, "labor_index", idx.slug);
    return `${idx.name} recorded ${idx.value.toFixed(1)}/100 (7-day change ${idx.delta_7d >= 0 ? "+" : ""}${idx.delta_7d.toFixed(1)}, n=${idx.sample_size}) [${ck}].`;
  });
  const indexParagraphsZh = indices.map((idx) => {
    const ck = citationFor(citations, "labor_index", idx.slug);
    return `${idx.name} 录得 ${idx.value.toFixed(1)}/100（7 天变化 ${idx.delta_7d >= 0 ? "+" : ""}${idx.delta_7d.toFixed(1)}，样本 ${idx.sample_size} 条）[${ck}]。`;
  });

  const pubParagraphsEn = publications.slice(0, 5).map((p) => {
    const ck = citationFor(citations, "publication", String(p.id));
    return `${p.title_en || p.title_zh} — ${p.summary_en || p.summary_zh || p.source_name} [${ck}].`;
  });
  const pubParagraphsZh = publications.slice(0, 5).map((p) => {
    const ck = citationFor(citations, "publication", String(p.id));
    return `${p.title_zh || p.title_en} — ${p.summary_zh || p.summary_en || p.source_name} [${ck}].`;
  });

  const body_en: ResearchReportBody = {
    kpis: kpisEn,
    key_takeaways: takeawaysEn,
    sections: [
      ...(indexParagraphsEn.length ? [{ heading: "Market Indices Snapshot", paragraphs: indexParagraphsEn }] : []),
      ...(pubParagraphsEn.length ? [{ heading: "Key Verified Signals", paragraphs: pubParagraphsEn }] : []),
    ],
    methodology: `Aggregated from ${publications.length} non-suppressed publications, ${indices.length} LabourLens Market Indices, and ${countries.length} country signal cohorts between ${periodStart} and ${periodEnd}.`,
    limitations: "Media-signal indices reflect tracked English-language sources and heuristic topic tagging; they are directional indicators rather than official national statistics.",
  };

  const body_zh: ResearchReportBody = {
    kpis: kpisZh,
    key_takeaways: takeawaysZh,
    sections: [
      ...(indexParagraphsZh.length ? [{ heading: "市场指数概览", paragraphs: indexParagraphsZh }] : []),
      ...(pubParagraphsZh.length ? [{ heading: "核心核验信号", paragraphs: pubParagraphsZh }] : []),
    ],
    methodology: `基于 ${periodStart} 至 ${periodEnd} 期间 ${publications.length} 篇已核验报道、${indices.length} 项市场指数与 ${countries.length} 个国家样本聚合生成。`,
    limitations: "媒体信号指数反映已追踪信源与主题分类结果，用于趋势研判，不等同于官方统计口径。",
  };

  const bulletLinesEn = takeawaysEn.slice(0, 3).map((t) => `• ${t.text.replace(/\s*\[C\d+\]/g, "")}`);
  const bulletLinesZh = takeawaysZh.slice(0, 3).map((t) => `• ${t.text.replace(/\s*\[C\d+\]/g, "")}`);

  const linkedin_post_en = [
    `Labour Market Pulse (${periodStart} – ${periodEnd})`,
    "",
    ...bulletLinesEn,
    "",
    `Full grounded report & citations on LabourLens:`,
    "#LabourMarket #WorkforceIntelligence #HiringTrends #AI",
  ].join("\n").slice(0, 1250);

  const linkedin_post_zh = [
    `劳动力市场周报（${periodStart} – ${periodEnd}）`,
    "",
    ...bulletLinesZh,
    "",
    `查看完整数据与核验引文（LabourLens）：`,
    "#劳动力市场 #招聘趋势 #人才洞察 #AI",
  ].join("\n").slice(0, 1250);

  return {
    title_en: `Global Labour Market Pulse: ${periodStart} to ${periodEnd}`,
    title_zh: `全球劳动力市场研报：${periodStart} 至 ${periodEnd}`,
    summary_en: takeawaysEn[0]?.text.replace(/\s*\[C\d+\]/g, "") ?? `Weekly evidence-backed synthesis across ${publications.length} labour-market signals.`,
    summary_zh: takeawaysZh[0]?.text.replace(/\s*\[C\d+\]/g, "") ?? `基于 ${publications.length} 条劳动力市场信号的周度核验研报。`,
    body_en,
    body_zh,
    linkedin_post_en,
    linkedin_post_zh,
    generation_mode: "deterministic",
  };
}
