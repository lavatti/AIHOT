import { DEFAULT_DARK_PALETTE, DEFAULT_LIGHT_PALETTE, type SiteAppearance, type SiteLayoutThemeId, type ThemePalette } from "@aihot/contracts/site";
import { UI_LOCALES, type UiLocale } from "@aihot/contracts/ui-locale";
import { audit } from "../audit.ts";
import { sql } from "../db.ts";
import { notifyPublicCache } from "../lib/cache-notify.ts";

const UI_LOCALES_KEY = "ui_locales";
const APPEARANCE_KEY = "site_appearance";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeLayoutTheme(input: unknown): SiteLayoutThemeId {
  return input === "default" ? "default" : "editorial-hero";
}

/** Normalize enabled UI locales: "en" is mandatory default and cannot be disabled. */
export function normalizeEnabledUiLocales(input: readonly string[] | null | undefined): UiLocale[] {
  const set = new Set<UiLocale>(["en"]);
  if (Array.isArray(input)) {
    for (const item of input) {
      if (item === "ru" || item === "zh") set.add(item);
    }
  }
  return UI_LOCALES.filter((l) => set.has(l));
}

export function normalizeThemePalette(
  input: Partial<ThemePalette> | null | undefined,
  fallback: ThemePalette = DEFAULT_LIGHT_PALETTE,
): ThemePalette {
  const pick = (val: unknown, def: string) =>
    typeof val === "string" && HEX_COLOR_RE.test(val.trim()) ? val.trim().toLowerCase() : def;
  return {
    bg: pick(input?.bg, fallback.bg),
    surface: pick(input?.surface, fallback.surface),
    sidebar: pick(input?.sidebar, fallback.sidebar),
    accent: pick(input?.accent, fallback.accent),
  };
}

export function validateThemePalette(input: Partial<ThemePalette> | null | undefined): string[] {
  const errors: string[] = [];
  for (const key of ["bg", "surface", "sidebar", "accent"] as const) {
    const val = input?.[key];
    if (typeof val !== "string" || !HEX_COLOR_RE.test(val.trim())) {
      errors.push(`${key} must be a valid #RRGGBB hex color`);
    }
  }
  return errors;
}

export function normalizeSiteAppearance(input: unknown): SiteAppearance {
  if (!input || typeof input !== "object") {
    return { layout: "editorial-hero", mode: "default", light: { ...DEFAULT_LIGHT_PALETTE }, dark: { ...DEFAULT_DARK_PALETTE } };
  }
  const obj = input as { layout?: unknown; mode?: unknown; light?: Partial<ThemePalette>; dark?: Partial<ThemePalette> };
  const layout = normalizeLayoutTheme(obj.layout);
  const mode = obj.mode === "custom" ? "custom" : "default";
  return {
    layout,
    mode,
    light: mode === "custom" ? normalizeThemePalette(obj.light, DEFAULT_LIGHT_PALETTE) : { ...DEFAULT_LIGHT_PALETTE },
    dark: mode === "custom" ? normalizeThemePalette(obj.dark, DEFAULT_DARK_PALETTE) : { ...DEFAULT_DARK_PALETTE },
  };
}

export async function loadUiLocaleSettings(): Promise<{ public: UiLocale[]; admin: UiLocale[] }> {
  try {
    const [row] = await sql<Array<{ value: { public?: string[]; admin?: string[]; enabled?: string[] } }>>`
      SELECT value FROM settings WHERE key = ${UI_LOCALES_KEY} LIMIT 1
    `;
    const val = row?.value;
    if (!val) return { public: [...UI_LOCALES], admin: [...UI_LOCALES] };
    // Backward compatibility with legacy { enabled: [...] } shape
    const pub = Array.isArray(val.public)
      ? normalizeEnabledUiLocales(val.public)
      : Array.isArray(val.enabled)
        ? normalizeEnabledUiLocales(val.enabled)
        : [...UI_LOCALES];
    const adm = Array.isArray(val.admin)
      ? normalizeEnabledUiLocales(val.admin)
      : [...UI_LOCALES];
    return { public: pub, admin: adm };
  } catch {
    return { public: [...UI_LOCALES], admin: [...UI_LOCALES] };
  }
}

export async function loadSiteAppearance(): Promise<SiteAppearance> {
  try {
    const [row] = await sql<Array<{ value: unknown }>>`
      SELECT value FROM settings WHERE key = ${APPEARANCE_KEY} LIMIT 1
    `;
    return normalizeSiteAppearance(row?.value);
  } catch {
    return { layout: "editorial-hero", mode: "default", light: { ...DEFAULT_LIGHT_PALETTE }, dark: { ...DEFAULT_DARK_PALETTE } };
  }
}

export async function saveUiLocaleSettings(
  input: { public?: readonly string[]; admin?: readonly string[] },
  reason: string,
  actor: string,
): Promise<{ public: UiLocale[]; admin: UiLocale[] }> {
  const before = await loadUiLocaleSettings();
  const next = {
    public: input.public ? normalizeEnabledUiLocales(input.public) : before.public,
    admin: input.admin ? normalizeEnabledUiLocales(input.admin) : before.admin,
  };
  await sql`
    INSERT INTO settings (key, value, updated_by, updated_at)
    VALUES (${UI_LOCALES_KEY}, ${sql.json(next as never)}, ${actor}, now())
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      updated_by = EXCLUDED.updated_by,
      updated_at = now()
  `;
  await audit(actor, "settings.ui_locales", `settings:${UI_LOCALES_KEY}`, reason, before, next);
  await notifyPublicCache("all").catch(() => {});
  return next;
}

export async function saveSiteAppearance(
  input: Partial<SiteAppearance>,
  reason: string,
  actor: string,
): Promise<SiteAppearance> {
  const before = await loadSiteAppearance();
  const layout = input.layout !== undefined ? normalizeLayoutTheme(input.layout) : normalizeLayoutTheme(before.layout);
  const mode = input.mode === "custom" ? "custom" : "default";
  if (mode === "custom") {
    const errors = [
      ...validateThemePalette(input.light),
      ...(input.dark !== undefined ? validateThemePalette(input.dark) : []),
    ];
    if (errors.length > 0) throw new Error(errors.join("; "));
  }
  const next: SiteAppearance = {
    layout,
    mode,
    light: mode === "custom" ? normalizeThemePalette(input.light, DEFAULT_LIGHT_PALETTE) : { ...DEFAULT_LIGHT_PALETTE },
    dark: mode === "custom" ? normalizeThemePalette(input.dark, DEFAULT_DARK_PALETTE) : { ...DEFAULT_DARK_PALETTE },
  };
  await sql`
    INSERT INTO settings (key, value, updated_by, updated_at)
    VALUES (${APPEARANCE_KEY}, ${sql.json(next as never)}, ${actor}, now())
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      updated_by = EXCLUDED.updated_by,
      updated_at = now()
  `;
  await audit(actor, "settings.appearance", `settings:${APPEARANCE_KEY}`, reason, before, next);
  await notifyPublicCache("all").catch(() => {});
  return next;
}
