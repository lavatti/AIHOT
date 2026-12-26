import { DEFAULT_LIGHT_PALETTE, type SiteAppearance, type ThemePalette } from "@aihot/contracts/site";

export const CUSTOM_THEME_STYLE_ID = "site-custom-theme";
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() ?? "";
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function normalizePalette(palette: Partial<ThemePalette> | undefined): ThemePalette {
  return {
    bg: safeHex(palette?.bg, DEFAULT_LIGHT_PALETTE.bg),
    surface: safeHex(palette?.surface, DEFAULT_LIGHT_PALETTE.surface),
    sidebar: safeHex(palette?.sidebar, DEFAULT_LIGHT_PALETTE.sidebar),
    accent: safeHex(palette?.accent, DEFAULT_LIGHT_PALETTE.accent),
  };
}

/**
 * Generates the light-mode custom palette CSS override.
 * Placed after <Links /> in <head> so it always wins the cascade over bundled app.css.
 */
export function buildCustomThemeCss(appearance?: SiteAppearance | null): string | null {
  if (!appearance || appearance.mode !== "custom") return null;
  const { bg, surface, sidebar, accent } = normalizePalette(appearance.light);
  return `html:not([data-theme="dark"]),:root:not([data-theme="dark"]){--bg:${bg};--bg-sunk:color-mix(in oklab,${bg} 94%,#000);--bg-muted:color-mix(in oklab,${bg} 89%,#000);--surface:${surface};--surface-2:${sidebar};--raised:${surface};--sidebar:${sidebar};--daybar:color-mix(in oklab,${bg} 95%,#000);--accent:${accent};--accent-ink:color-mix(in oklab,${accent} 85%,#000);--accent-soft:color-mix(in oklab,${accent} 10%,transparent);--accent-softer:color-mix(in oklab,${accent} 6%,transparent);}`;
}

/**
 * Immediately updates or removes <style id="site-custom-theme"> in document.head
 * so appearance changes in /admin/settings take effect without a manual reload.
 */
export function syncCustomThemeStyle(appearance?: SiteAppearance | null): void {
  if (typeof document === "undefined") return;
  const css = buildCustomThemeCss(appearance);
  const existing = document.getElementById(CUSTOM_THEME_STYLE_ID);
  if (!css) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.textContent = css;
    return;
  }
  const style = document.createElement("style");
  style.id = CUSTOM_THEME_STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}
