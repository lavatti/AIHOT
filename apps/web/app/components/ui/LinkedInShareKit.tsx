import { useState } from "react";
import { buildLinkedInDraft, type SharePostLang } from "@aihot/contracts/share-draft";
import { copyText } from "../../lib/clipboard";
import { useT } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale";
import { IconCheck, IconCopy, IconExternal } from "../icons";

export interface LinkedInShareKitProps {
  title: string;
  summary?: string | null;
  sourceName?: string | null;
  canonicalUrl: string;
  posts?: { en?: string; ru?: string; zh?: string };
  className?: string;
}

/**
 * Reusable LinkedIn Share Kit with EN / RU / 中文 draft switcher,
 * 1-click Copy Post (with canonical URL), and direct Share on LinkedIn CTA.
 */
export function LinkedInShareKit({
  title,
  summary,
  sourceName,
  canonicalUrl,
  posts,
  className = "",
}: LinkedInShareKitProps) {
  const t = useT();
  const uiLocale = useUiLocale();
  const initialLang: SharePostLang = uiLocale === "ru" ? "ru" : uiLocale === "zh" ? "zh" : "en";
  const [postLang, setPostLang] = useState<SharePostLang>(initialLang);
  const [copied, setCopied] = useState(false);

  const body = (posts?.[postLang] && posts[postLang]!.trim()) || buildLinkedInDraft(postLang, title, summary, sourceName);
  const shareTextWithUrl = `${body}\n${canonicalUrl}`;
  const linkedinShareHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(canonicalUrl)}`;

  const handleCopy = () => {
    copyText(shareTextWithUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <section
      data-testid="linkedin-share-kit"
      className={`rounded-card border border-accent/35 bg-surface p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-ui-body-sm font-semibold text-ink">
            {t("LinkedIn 分享工具包", "LinkedIn Share Kit")}
          </h2>
          <p className="mt-0.5 text-ui-caption text-ink-3">
            {t("一键复制带链接的 LinkedIn 贴文草稿", "Copy a ready-to-post LinkedIn draft with the canonical link")}
          </p>
        </div>
        <div className="inline-flex rounded-control border border-line bg-bg-sunk p-0.5 text-ui-caption" role="tablist" aria-label="LinkedIn post language">
          {([
            { id: "en", label: "EN" },
            { id: "ru", label: "RU" },
            { id: "zh", label: "ZH" },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={postLang === tab.id}
              onClick={() => setPostLang(tab.id)}
              className={`rounded-control px-2.5 py-1 transition-colors ${
                postLang === tab.id ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <details className="mt-3 sm:open" open>
        <summary className="cursor-pointer select-none text-ui-caption font-medium text-ink-3 sm:hidden">
          {t("预览贴文", "Preview post")}
        </summary>
        <pre className="mt-2 whitespace-pre-wrap rounded-control border border-line-soft bg-bg p-3 font-sans text-ui-caption leading-relaxed text-ink-2">
          {body}
        </pre>
      </details>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-3 py-1.5 text-ui-caption font-medium text-ink transition-colors hover:border-accent/60 hover:bg-bg-sunk touch:min-h-11"
        >
          {copied ? <IconCheck size={14} className="text-ok" /> : <IconCopy size={14} />}
          {copied ? t("已复制", "Copied") : t("复制 LinkedIn 贴文", "Copy LinkedIn Post")}
        </button>
        <a
          href={linkedinShareHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3 py-1.5 text-ui-caption font-medium text-accent-contrast transition-opacity hover:opacity-90 touch:min-h-11"
        >
          <span>{t("分享到 LinkedIn", "Share on LinkedIn")}</span>
          <IconExternal size={13} />
        </a>
      </div>
    </section>
  );
}
