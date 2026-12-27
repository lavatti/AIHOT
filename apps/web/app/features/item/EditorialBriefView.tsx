import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import { IconCheck } from "../../components/icons";
import { LinkedInShareKit } from "../../components/ui/LinkedInShareKit";

export interface ClientEditorialBrief {
  confidence: "confirmed" | "reported" | "unconfirmed";
  impactLevel: "low" | "medium" | "high";
  affectedGroups: string[];
  executiveBrief: string;
  keyTakeaways: string[];
  deepDiveSections: Array<{ heading: string; body: string }>;
  impactAnalysis: string;
  actionChecklist: string[];
  linkedinPostEn: string;
  linkedinPostRu?: string;
}

interface BriefApiPayload {
  brief?: ClientEditorialBrief;
}

/**
 * Fetches and renders the structured seo.beer-style Editorial Briefing
 * for an article. Gracefully falls back to the basic LinkedInShareKit
 * when the briefing endpoint is unavailable or still pending.
 */
export function EditorialBriefView({
  articleId,
  title,
  summary,
  sourceName,
  canonicalUrl,
  className = "",
}: {
  articleId: string;
  title: string;
  summary?: string | null;
  sourceName?: string | null;
  canonicalUrl: string;
  className?: string;
}) {
  const t = useT();
  const [brief, setBrief] = useState<ClientEditorialBrief | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/editorial-briefs/${encodeURIComponent(articleId)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<BriefApiPayload>) : null))
      .then((data) => {
        if (data?.brief && Array.isArray(data.brief.keyTakeaways)) setBrief(data.brief);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [articleId]);

  const confidenceLabel =
    brief?.confidence === "confirmed"
      ? t("已证实", "Confirmed")
      : brief?.confidence === "reported"
        ? t("权威报道", "Reported")
        : t("待证实", "Unconfirmed");

  const impactLabel =
    brief?.impactLevel === "high"
      ? t("高影响", "High Impact")
      : brief?.impactLevel === "medium"
        ? t("中影响", "Medium Impact")
        : t("低影响", "Low Impact");

  return (
    <div className={`space-y-5 ${className}`} data-testid="editorial-brief-view" aria-busy={loading}>
      {loading && !brief && (
        <div className="space-y-3 rounded-card border border-line bg-surface p-4 sm:p-5" aria-hidden="true">
          <div className="h-4 w-36 animate-pulse rounded bg-bg-sunk" />
          <div className="h-3.5 w-full animate-pulse rounded bg-bg-sunk" />
          <div className="h-3.5 w-5/6 animate-pulse rounded bg-bg-sunk" />
        </div>
      )}
      {brief && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 text-ui-caption">
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-ink-2">
              {confidenceLabel}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                brief.impactLevel === "high"
                  ? "border-accent/40 bg-accent-softer text-accent"
                  : "border-line bg-surface text-ink-2"
              }`}
            >
              {impactLabel}
            </span>
            {brief.affectedGroups.length > 0 && (
              <span className="text-ink-3">
                {t("影响人群：", "Affected: ")}
                <span className="font-medium text-ink-2">{brief.affectedGroups.join(" · ")}</span>
              </span>
            )}
          </div>

          <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-ui-body-sm font-semibold text-ink">
                {t("核心要点", "Key Takeaways")}
              </h2>
              <span className="text-ui-caption text-ink-4">
                {brief.keyTakeaways.length} {t("条事实", "facts")}
              </span>
            </div>
            <ol className="mt-3 space-y-2.5 text-ui-body-sm leading-relaxed text-ink-2">
              {brief.keyTakeaways.map((fact, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mono tabular-nums mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-softer text-ui-caption font-semibold text-accent">
                    {idx + 1}
                  </span>
                  <span>{fact}</span>
                </li>
              ))}
            </ol>
          </section>

          {brief.deepDiveSections.length > 0 && (
            <div className="space-y-4">
              {brief.deepDiveSections.map((sec, idx) => (
                <section key={idx} id={`brief-sec-${idx + 1}`} className="rounded-card border border-line-soft bg-surface/60 p-4 sm:p-5">
                  <h2 className="text-ui-body-sm font-semibold text-ink">
                    {idx + 1}. {sec.heading}
                  </h2>
                  <p className="mt-2 text-ui-body-sm leading-[1.75] text-ink-2">{sec.body}</p>
                </section>
              ))}
            </div>
          )}

          <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
            <h2 className="text-ui-body-sm font-semibold text-ink">
              {t("影响分析", "Impact Analysis")}
            </h2>
            <p className="mt-2 text-ui-body-sm leading-[1.75] text-ink-2">{brief.impactAnalysis}</p>
          </section>

          <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
            <h2 className="text-ui-body-sm font-semibold text-ink">
              {t("行动清单", "Action Checklist")}
            </h2>
            <ul className="mt-3 space-y-2 text-ui-body-sm leading-relaxed text-ink-2">
              {brief.actionChecklist.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <IconCheck size={15} aria-hidden="true" className="mt-1 shrink-0 text-accent" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <LinkedInShareKit
        title={title}
        summary={brief?.executiveBrief ?? summary}
        sourceName={sourceName}
        canonicalUrl={canonicalUrl}
        posts={brief ? { en: brief.linkedinPostEn, ru: brief.linkedinPostRu } : undefined}
      />
    </div>
  );
}
