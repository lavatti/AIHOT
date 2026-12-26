// Multi-variant editorial fallback cover for news cards without a real thumbnail (seo.beer pattern).
// Uses deterministic hashing on (id + category + sourceName) across 6 distinct visual compositions
// and theme-aware palette accents so adjacent imageless cards on /all NEVER look like identical copies.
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

const PALETTES = [
  { a: "#176b75", b: "#7EA2CE", c: "#20242D" },
  { a: "#235789", b: "#5DA9E9", c: "#1B2A41" },
  { a: "#A65011", b: "#D4A373", c: "#2C241E" },
  { a: "#2F6F5E", b: "#84A98C", c: "#1B2E29" },
  { a: "#4A5568", b: "#7EA2CE", c: "#1A202C" },
  { a: "#7C3F58", b: "#B5838D", c: "#2B1E24" },
] as const;

const COMPOSITIONS = ["bars", "grid", "split", "orbit", "columns", "diagonal"] as const;
type Composition = (typeof COMPOSITIONS)[number];

function resolveVariant(category?: string | null, tags?: string[] | null): CoverVariant {
  if (tags?.some((tag) => /layoff/i.test(tag))) return "layoffs";
  if (!category) return "default";
  return VARIANT_MAP[category.trim().toLowerCase()] ?? "default";
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function monogramOf(sourceName?: string | null, variant?: CoverVariant): string {
  const cleaned = (sourceName ?? "").trim();
  if (cleaned) {
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
    return cleaned.slice(0, 2).toUpperCase();
  }
  return (variant ?? "LL").slice(0, 2).toUpperCase();
}

function CompositionArt({
  comp,
  palette,
  seed,
  monogram,
}: {
  comp: Composition;
  palette: (typeof PALETTES)[number];
  seed: number;
  monogram: string;
}) {
  const h1 = 16 + (seed % 26);
  const h2 = 24 + ((seed >>> 3) % 24);
  const h3 = 18 + ((seed >>> 6) % 30);
  const h4 = 28 + ((seed >>> 9) % 22);
  const flip = seed % 2 === 1;

  switch (comp) {
    case "bars":
      return (
        <>
          <path d="M0 54H96M0 36H96M0 18H96" stroke={palette.b} strokeOpacity="0.24" strokeWidth="1" />
          <rect x="12" y={62 - h1} width="12" height={h1} rx="2" fill={palette.b} fillOpacity="0.58" />
          <rect x="30" y={62 - h2} width="12" height={h2} rx="2" fill={palette.a} fillOpacity="0.72" />
          <rect x="48" y={62 - h3} width="12" height={h3} rx="2" fill={palette.a} fillOpacity="0.92" />
          <rect x="66" y={62 - h4} width="14" height={h4} rx="2" fill={palette.c} fillOpacity="0.85" />
          <circle cx="73" cy={62 - h4} r="2.5" fill={palette.b} />
        </>
      );
    case "grid":
      return (
        <>
          <path d="M0 18H96M0 36H96M0 54H96M24 0V72M48 0V72M72 0V72" stroke={palette.b} strokeOpacity="0.22" strokeWidth="1" />
          <rect x={flip ? 14 : 50} y="14" width="30" height="20" rx="3" fill={palette.a} fillOpacity="0.86" />
          <rect x={flip ? 50 : 14} y="34" width="30" height="22" rx="3" fill={palette.b} fillOpacity="0.45" />
          <circle cx={flip ? 66 : 28} cy="22" r="7" fill={palette.c} fillOpacity="0.78" />
          <rect x={flip ? 14 : 52} y="44" width="24" height="4" rx="2" fill={palette.c} fillOpacity="0.65" />
        </>
      );
    case "split":
      return (
        <>
          <rect x={flip ? 0 : 48} y="0" width="48" height="72" fill={palette.a} fillOpacity="0.9" />
          <path
            d={flip ? "M56 50L66 38L76 44L88 22" : "M10 50L20 38L30 44L42 22"}
            stroke={palette.a}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <circle cx={flip ? 88 : 42} cy="22" r="2.5" fill={palette.b} />
          <text
            x={flip ? 24 : 72}
            y="41"
            textAnchor="middle"
            fontWeight="700"
            fill="#faf9f6"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            letterSpacing="0.06em"
            style={{ fontSize: "var(--text-ui-body-lg)" }}
          >
            {monogram}
          </text>
        </>
      );
    case "orbit":
      return (
        <>
          <circle cx={flip ? 34 : 62} cy="36" r="24" stroke={palette.b} strokeOpacity="0.38" strokeWidth="1.2" fill="none" />
          <circle cx={flip ? 34 : 62} cy="36" r="14" fill={palette.a} fillOpacity="0.18" stroke={palette.a} strokeOpacity="0.75" strokeWidth="1.2" />
          <circle cx={flip ? 34 : 62} cy="36" r="5" fill={palette.a} />
          <circle cx={flip ? 58 : 38} cy="22" r="4" fill={palette.b} />
          <circle cx={flip ? 54 : 42} cy="52" r="3" fill={palette.c} fillOpacity="0.75" />
          <rect x={flip ? 64 : 10} y="30" width="22" height="3.5" rx="1.75" fill={palette.c} fillOpacity="0.6" />
          <rect x={flip ? 64 : 10} y="38" width="16" height="3" rx="1.5" fill={palette.b} fillOpacity="0.7" />
        </>
      );
    case "columns":
      return (
        <>
          <rect x="12" y="12" width="72" height="5" rx="1.5" fill={palette.c} fillOpacity="0.82" />
          <rect x="14" y="23" width="11" height={18 + (seed % 14)} rx="2" fill={palette.a} fillOpacity="0.82" />
          <rect x="31" y="23" width="11" height={22 + ((seed >>> 2) % 10)} rx="2" fill={palette.b} fillOpacity="0.72" />
          <rect x="48" y="23" width="11" height={16 + ((seed >>> 4) % 16)} rx="2" fill={palette.a} fillOpacity="0.64" />
          <rect x="65" y="23" width="11" height={24 + ((seed >>> 5) % 8)} rx="2" fill={palette.b} fillOpacity="0.85" />
          <rect x="12" y="57" width="72" height="4.5" rx="1.5" fill={palette.c} fillOpacity="0.68" />
        </>
      );
    case "diagonal":
    default:
      return (
        <>
          <path d={flip ? "M16 -8L96 72L96 36L52 -8Z" : "M-8 56L56 -8L84 -8L-8 84Z"} fill={palette.a} fillOpacity="0.18" />
          <path d={flip ? "M-8 24L40 72L60 72L-8 4Z" : "M18 72L96 -6L96 14L38 72Z"} fill={palette.b} fillOpacity="0.22" />
          <rect x="16" y="16" width="64" height="40" rx="4" fill={palette.c} fillOpacity="0.86" />
          <rect x="24" y="26" width="24" height="3.5" rx="1.75" fill="#faf9f6" fillOpacity="0.92" />
          <rect x="24" y="34" width="38" height="2.5" rx="1.25" fill={palette.b} fillOpacity="0.85" />
          <path d="M24 46L34 42L44 45L58 39L70 43" stroke={palette.a} strokeWidth="2" strokeLinecap="round" fill="none" />
        </>
      );
  }
}

export const TopicCover = memo(function TopicCover({
  id,
  category,
  tags,
  sourceName,
  className = "h-20 w-[124px] rounded-control lg:h-[84px] lg:w-[140px]",
}: {
  id?: string | null;
  category?: string | null;
  tags?: string[] | null;
  sourceName?: string | null;
  className?: string;
}) {
  const variant = resolveVariant(category, tags);
  const seed = hashSeed(`${id ?? ""}|${sourceName ?? ""}|${variant}|${(tags ?? []).join(",")}`);
  const compIdx = seed % COMPOSITIONS.length;
  const palIdx = (seed >>> 4) % PALETTES.length;
  const comp = COMPOSITIONS[compIdx]!;
  const palette = PALETTES[palIdx]!;
  const monogram = monogramOf(sourceName, variant);

  return (
    <div
      aria-hidden="true"
      data-topic-cover={variant}
      data-cover-variant={`${variant}-${comp}-${palIdx}`}
      className={`relative shrink-0 overflow-hidden border border-line-soft bg-bg-sunk ${className}`}
    >
      <svg viewBox="0 0 96 72" width="140" height="84" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        <rect x="0" y="0" width="96" height="72" className="fill-[#f7f5f0] dark:fill-[#1b2429]" />
        <CompositionArt comp={comp} palette={palette} seed={seed} monogram={monogram} />
        <rect x="0" y="69" width="96" height="3" fill={palette.a} fillOpacity="0.82" />
      </svg>
    </div>
  );
});
