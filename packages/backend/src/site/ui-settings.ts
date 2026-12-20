import { BRAND_THEME_PRESETS, type BrandThemePreset } from "@aihot/contracts/site";
import { UI_LOCALES, type UiLocale } from "@aihot/contracts/ui-locale";
import { audit } from "../audit.ts";
import { sql } from "../db.ts";
import { notifyPublicCache } from "../lib/cache-notify.ts";

const UI_LOCALES_KEY = "ui_locales";
const APPEARANCE_KEY = "site_appearance";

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

export function normalizeBrandThemePreset(input: unknown): BrandThemePreset {
  return typeof input === "string" && (BRAND_THEME_PRESETS as readonly string[]).includes(input)
    ? (input as BrandThemePreset)
    : "default";
}

export async function loadEnabledUiLocales(): Promise<UiLocale[]> {
  try {
    const [row] = await sql<Array<{ value: { enabled?: string[] } }>>`
      SELECT value FROM settings WHERE key = ${UI_LOCALES_KEY} LIMIT 1
    `;
    if (!row?.value || !Array.isArray(row.value.enabled)) return [...UI_LOCALES];
    return normalizeEnabledUiLocales(row.value.enabled);
  } catch {
    return [...UI_LOCALES];
  }
}

export async function loadSiteThemePreset(): Promise<BrandThemePreset> {
  try {
    const [row] = await sql<Array<{ value: { themePreset?: string } }>>`
      SELECT value FROM settings WHERE key = ${APPEARANCE_KEY} LIMIT 1
    `;
    return normalizeBrandThemePreset(row?.value?.themePreset);
  } catch {
    return "default";
  }
}

export async function saveEnabledUiLocales(
  enabledInput: readonly string[],
  reason: string,
  actor: string,
): Promise<{ enabled: UiLocale[] }> {
  const before = await loadEnabledUiLocales();
  const next = normalizeEnabledUiLocales(enabledInput);
  await sql`
    INSERT INTO settings (key, value, updated_by, updated_at)
    VALUES (${UI_LOCALES_KEY}, ${sql.json({ enabled: next } as never)}, ${actor}, now())
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      updated_by = EXCLUDED.updated_by,
      updated_at = now()
  `;
  await audit(actor, "settings.ui_locales", `settings:${UI_LOCALES_KEY}`, reason, { enabled: before }, { enabled: next });
  await notifyPublicCache("all").catch(() => {});
  return { enabled: next };
}

export async function saveSiteThemePreset(
  presetInput: unknown,
  reason: string,
  actor: string,
): Promise<{ themePreset: BrandThemePreset }> {
  const before = await loadSiteThemePreset();
  const next = normalizeBrandThemePreset(presetInput);
  await sql`
    INSERT INTO settings (key, value, updated_by, updated_at)
    VALUES (${APPEARANCE_KEY}, ${sql.json({ themePreset: next } as never)}, ${actor}, now())
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      updated_by = EXCLUDED.updated_by,
      updated_at = now()
  `;
  await audit(actor, "settings.appearance", `settings:${APPEARANCE_KEY}`, reason, { themePreset: before }, { themePreset: next });
  await notifyPublicCache("all").catch(() => {});
  return { themePreset: next };
}
