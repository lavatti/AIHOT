export type PromoThemeId = "indigo" | "emerald" | "amber" | "rose" | "dark" | "accent" | "surface";

export interface PromoThemeSpec {
  id: PromoThemeId;
  labelEn: string;
  labelRu: string;
  cardClass: string;
  badgeClass: string;
  titleClass: string;
  subtitleClass: string;
  highlightClass: string;
  ctaClass: string;
  dotActiveClass: string;
  dotIdleClass: string;
  iconClass: string;
  swatchHex: string;
}

export const PROMO_THEMES: Readonly<Record<PromoThemeId, PromoThemeSpec>> = {
  indigo: {
    id: "indigo",
    labelEn: "Indigo (Course)",
    labelRu: "Индиго (Курс)",
    cardClass: "border-indigo-400/40 bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-800 text-white",
    badgeClass: "bg-white/20 text-white",
    titleClass: "text-white",
    subtitleClass: "text-indigo-100",
    highlightClass: "text-amber-300",
    ctaClass: "bg-white text-indigo-800 group-hover:bg-indigo-50",
    dotActiveClass: "w-4 bg-white",
    dotIdleClass: "w-1.5 bg-white/40 hover:bg-white/70",
    iconClass: "text-white/80 group-hover:text-white",
    swatchHex: "#4f46e5",
  },
  emerald: {
    id: "emerald",
    labelEn: "Emerald (Discount)",
    labelRu: "Изумруд (Скидка)",
    cardClass: "border-emerald-400/40 bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white",
    badgeClass: "bg-white/20 text-white",
    titleClass: "text-white",
    subtitleClass: "text-emerald-100",
    highlightClass: "text-lime-200",
    ctaClass: "bg-white text-emerald-800 group-hover:bg-emerald-50",
    dotActiveClass: "w-4 bg-white",
    dotIdleClass: "w-1.5 bg-white/40 hover:bg-white/70",
    iconClass: "text-white/80 group-hover:text-white",
    swatchHex: "#059669",
  },
  amber: {
    id: "amber",
    labelEn: "Amber (Promo)",
    labelRu: "Янтарь (Акция)",
    cardClass: "border-amber-500/50 bg-gradient-to-br from-amber-400 via-amber-400 to-orange-500 text-neutral-950",
    badgeClass: "bg-neutral-950/15 text-neutral-950",
    titleClass: "text-neutral-950",
    subtitleClass: "text-neutral-900/85",
    highlightClass: "text-neutral-950",
    ctaClass: "bg-neutral-950 text-amber-300 group-hover:bg-neutral-900",
    dotActiveClass: "w-4 bg-neutral-950",
    dotIdleClass: "w-1.5 bg-neutral-950/35 hover:bg-neutral-950/60",
    iconClass: "text-neutral-900/75 group-hover:text-neutral-950",
    swatchHex: "#f59e0b",
  },
  rose: {
    id: "rose",
    labelEn: "Rose (Urgent)",
    labelRu: "Коралл (Срочно)",
    cardClass: "border-rose-400/40 bg-gradient-to-br from-rose-600 via-rose-700 to-pink-800 text-white",
    badgeClass: "bg-white/20 text-white",
    titleClass: "text-white",
    subtitleClass: "text-rose-100",
    highlightClass: "text-yellow-200",
    ctaClass: "bg-white text-rose-800 group-hover:bg-rose-50",
    dotActiveClass: "w-4 bg-white",
    dotIdleClass: "w-1.5 bg-white/40 hover:bg-white/70",
    iconClass: "text-white/80 group-hover:text-white",
    swatchHex: "#e11d48",
  },
  dark: {
    id: "dark",
    labelEn: "Obsidian (Club)",
    labelRu: "Графит (Клуб)",
    cardClass: "border-neutral-700 bg-gradient-to-br from-neutral-900 via-slate-900 to-zinc-950 text-white",
    badgeClass: "bg-amber-400/20 text-amber-300",
    titleClass: "text-white",
    subtitleClass: "text-neutral-300",
    highlightClass: "text-amber-300",
    ctaClass: "bg-amber-400 text-neutral-950 group-hover:bg-amber-300",
    dotActiveClass: "w-4 bg-amber-300",
    dotIdleClass: "w-1.5 bg-white/30 hover:bg-white/60",
    iconClass: "text-amber-300/80 group-hover:text-amber-200",
    swatchHex: "#171717",
  },
  accent: {
    id: "accent",
    labelEn: "Brand Accent",
    labelRu: "Акцент бренда",
    cardClass: "border-accent/40 bg-accent text-white",
    badgeClass: "bg-white/20 text-white",
    titleClass: "text-white",
    subtitleClass: "text-white/90",
    highlightClass: "text-white",
    ctaClass: "bg-white text-accent group-hover:bg-white/90",
    dotActiveClass: "w-4 bg-white",
    dotIdleClass: "w-1.5 bg-white/40 hover:bg-white/70",
    iconClass: "text-white/80 group-hover:text-white",
    swatchHex: "var(--accent)",
  },
  surface: {
    id: "surface",
    labelEn: "Neutral",
    labelRu: "Сдержанный",
    cardClass: "border-line border-t-2 border-t-accent bg-surface text-ink",
    badgeClass: "bg-accent-soft text-accent",
    titleClass: "text-ink",
    subtitleClass: "text-ink-3",
    highlightClass: "text-accent",
    ctaClass: "bg-accent-soft text-accent group-hover:bg-accent group-hover:text-white",
    dotActiveClass: "w-4 bg-accent",
    dotIdleClass: "w-1.5 bg-line-strong hover:bg-ink-4",
    iconClass: "text-ink-4 group-hover:text-accent",
    swatchHex: "#64748b",
  },
};

export const PROMO_THEME_LIST: readonly PromoThemeSpec[] = Object.values(PROMO_THEMES);

export function resolvePromoTheme(theme?: string): PromoThemeSpec {
  if (theme && theme in PROMO_THEMES) {
    return PROMO_THEMES[theme as PromoThemeId];
  }
  return PROMO_THEMES.indigo;
}

/** Validates #RRGGBB and returns automatic high-contrast foreground polarity (light text on dark bg). */
export function isHexColor(raw?: string): raw is string {
  return typeof raw === "string" && /^#[0-9a-fA-F]{6}$/.test(raw.trim());
}

export function isLightBackground(hex: string): boolean {
  const clean = hex.trim().slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.58;
}
