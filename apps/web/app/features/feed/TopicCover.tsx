// Branded inline SVG fallback cover for news cards without a real thumbnail (seo.beer pattern).
// Uses Artanovskaya / LabourLens palette: Deep Teal (#176b75), Charcoal (#20242D),
// Warm Paper (#faf9f6), and Slate Blue (#7EA2CE). Renders 100% offline in light and dark mode.
import { memo } from "react";

type CoverVariant = "hiring" | "layoffs" | "compensation" | "policy" | "skills" | "remote" | "research" | "default";

const VARIANT_MAP: Record<string, CoverVariant> = {
  // Semantic keys
  hiring: "hiring",
  layoffs: "layoffs",
  compensation: "compensation",
  policy: "policy",
  skills: "skills",
  remote: "remote",
  research: "research",
  // Active taxonomy DB keys (industry/taxonomy.ts)
  "ai-models": "hiring",
  "ai-products": "compensation",
  industry: "policy",
  paper: "research",
  tip: "remote",
  opinion: "skills",
};

function resolveVariant(category?: string | null, tags?: string[] | null): CoverVariant {
  if (tags?.some((tag) => /layoff/i.test(tag))) return "layoffs";
  if (!category) return "default";
  return VARIANT_MAP[category.trim().toLowerCase()] ?? "default";
}

function CoverPattern({ variant }: { variant: CoverVariant }) {
  switch (variant) {
    case "hiring":
      // Rising talent-pipeline bar chart
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <path d="M0 54H96M0 36H96M0 18H96" stroke="#7EA2CE" strokeOpacity="0.22" strokeWidth="1" />
          <rect x="14" y="42" width="12" height="18" rx="2" fill="#7EA2CE" fillOpacity="0.55" />
          <rect x="32" y="32" width="12" height="28" rx="2" fill="#176b75" fillOpacity="0.65" />
          <rect x="50" y="23" width="12" height="37" rx="2" fill="#176b75" fillOpacity="0.88" />
          <rect x="68" y="13" width="14" height="47" rx="2" className="fill-[#20242D] dark:fill-[#7EA2CE]" />
          <circle cx="75" cy="13" r="2.5" className="fill-[#176b75] dark:fill-[#12ccd8]" />
        </>
      );
    case "layoffs":
      // Stepped downward restructuring blocks
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <path d="M0 54H96M0 36H96M0 18H96" stroke="#20242D" strokeOpacity="0.1" strokeWidth="1" />
          <rect x="14" y="16" width="14" height="44" rx="2" className="fill-[#20242D] dark:fill-[#6b7684]" fillOpacity="0.85" />
          <rect x="34" y="27" width="14" height="33" rx="2" fill="#7EA2CE" fillOpacity="0.65" />
          <rect x="54" y="39" width="14" height="21" rx="2" fill="#176b75" fillOpacity="0.45" />
          <rect x="74" y="49" width="10" height="11" rx="2" fill="#b3402a" fillOpacity="0.72" />
          <path d="M21 12L79 44" stroke="#b3402a" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="3 3" strokeOpacity="0.65" />
        </>
      );
    case "compensation":
      // Layered pay-band horizontal bars & median marker
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <rect x="14" y="16" width="52" height="8" rx="4" fill="#7EA2CE" fillOpacity="0.42" />
          <rect x="14" y="31" width="68" height="9" rx="4.5" fill="#176b75" fillOpacity="0.88" />
          <rect x="14" y="47" width="42" height="8" rx="4" className="fill-[#20242D] dark:fill-[#7EA2CE]" fillOpacity="0.7" />
          <line x1="56" y1="10" x2="56" y2="62" className="stroke-[#20242D] dark:stroke-[#e7eceb]" strokeOpacity="0.45" strokeWidth="1.25" strokeDasharray="2.5 2.5" />
          <circle cx="56" cy="35.5" r="4" className="fill-[#faf9f6] stroke-[#176b75] dark:fill-[#1d272b] dark:stroke-[#12ccd8]" strokeWidth="2" />
        </>
      );
    case "policy":
      // Editorial columns / legislative framework motif
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <rect x="12" y="12" width="72" height="6" rx="1.5" className="fill-[#20242D] dark:fill-[#7EA2CE]" />
          <rect x="16" y="23" width="11" height="29" rx="2" fill="#176b75" fillOpacity="0.75" />
          <rect x="33" y="23" width="11" height="29" rx="2" fill="#7EA2CE" fillOpacity="0.65" />
          <rect x="50" y="23" width="11" height="29" rx="2" fill="#176b75" fillOpacity="0.75" />
          <rect x="67" y="23" width="11" height="29" rx="2" fill="#7EA2CE" fillOpacity="0.65" />
          <rect x="12" y="56" width="72" height="5" rx="1.5" className="fill-[#20242D] dark:fill-[#e7eceb]" fillOpacity="0.78" />
        </>
      );
    case "skills":
      // Interconnected AI & workforce skill graph
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <circle cx="48" cy="36" r="24" stroke="#7EA2CE" strokeOpacity="0.28" strokeWidth="1" fill="none" />
          <path d="M22 48L44 24L72 28L56 52L22 48ZM44 24L56 52" stroke="#176b75" strokeOpacity="0.55" strokeWidth="1.5" fill="none" />
          <circle cx="22" cy="48" r="5" fill="#7EA2CE" />
          <circle cx="44" cy="24" r="6" fill="#176b75" />
          <circle cx="72" cy="28" r="4.5" className="fill-[#20242D] dark:fill-[#7EA2CE]" />
          <circle cx="56" cy="52" r="5.5" fill="#176b75" fillOpacity="0.82" />
        </>
      );
    case "remote":
      // Distributed overlapping workspace cards
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <rect x="14" y="16" width="40" height="28" rx="4" fill="#7EA2CE" fillOpacity="0.32" stroke="#7EA2CE" strokeOpacity="0.55" strokeWidth="1.2" />
          <rect x="42" y="28" width="40" height="28" rx="4" fill="#176b75" fillOpacity="0.18" stroke="#176b75" strokeOpacity="0.7" strokeWidth="1.2" />
          <circle cx="24" cy="26" r="3" className="fill-[#20242D] dark:fill-[#e7eceb]" fillOpacity="0.7" />
          <rect x="50" y="37" width="22" height="3" rx="1.5" fill="#176b75" />
          <rect x="50" y="43" width="14" height="3" rx="1.5" fill="#7EA2CE" />
          <path d="M54 24C62 20 68 22 72 28" stroke="#176b75" strokeWidth="1.2" strokeDasharray="2 2" fill="none" strokeOpacity="0.7" />
        </>
      );
    case "research":
      // Editorial briefing / citation page with sparkline
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <rect x="20" y="10" width="56" height="52" rx="4" className="fill-white dark:fill-[#161e21]" stroke="#d1d9d5" strokeOpacity="0.9" strokeWidth="1" />
          <rect x="28" y="19" width="28" height="3.5" rx="1.5" className="fill-[#20242D] dark:fill-[#e7eceb]" fillOpacity="0.82" />
          <rect x="28" y="26" width="40" height="2.5" rx="1.25" fill="#7EA2CE" fillOpacity="0.55" />
          <path d="M28 50L38 43L48 46L59 35L68 38" stroke="#176b75" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="59" cy="35" r="2.5" fill="#176b75" />
        </>
      );
    default:
      // Clean editorial dot-grid with diagonal teal ribbon
      return (
        <>
          <rect x="0" y="0" width="96" height="72" className="fill-[#faf9f6] dark:fill-[#1d272b]" />
          <path d="M0 18H96M0 36H96M0 54H96M24 0V72M48 0V72M72 0V72" stroke="#7EA2CE" strokeOpacity="0.18" strokeWidth="1" />
          <path d="M-8 62L62 -8L84 -8L-8 84Z" fill="#176b75" fillOpacity="0.14" />
          <rect x="28" y="24" width="40" height="24" rx="4" fill="#176b75" fillOpacity="0.88" />
          <rect x="36" y="32" width="16" height="3" rx="1.5" fill="#faf9f6" />
          <rect x="36" y="38" width="24" height="2.5" rx="1.25" fill="#7EA2CE" />
        </>
      );
  }
}

export const TopicCover = memo(function TopicCover({
  category,
  tags,
  className = "h-20 w-[124px] rounded-control lg:h-[84px] lg:w-[140px]",
}: {
  category?: string | null;
  tags?: string[] | null;
  className?: string;
}) {
  const variant = resolveVariant(category, tags);
  return (
    <div
      aria-hidden="true"
      data-topic-cover={variant}
      className={`shrink-0 overflow-hidden border border-line-soft bg-[#faf9f6] dark:bg-[#1d272b] ${className}`}
    >
      <svg viewBox="0 0 96 72" width="140" height="84" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        <CoverPattern variant={variant} />
        <rect x="0" y="69" width="96" height="3" fill="#176b75" fillOpacity="0.72" />
      </svg>
    </div>
  );
});
