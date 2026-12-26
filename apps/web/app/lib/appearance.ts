import { DEFAULT_DARK_PALETTE, DEFAULT_LIGHT_PALETTE, type SiteAppearance, type ThemePalette } from "@aihot/contracts/site";

export const CUSTOM_THEME_STYLE_ID = "site-custom-theme";
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() ?? "";
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function normalizePalette(
  palette: Partial<ThemePalette> | undefined,
  fallback: ThemePalette = DEFAULT_LIGHT_PALETTE,
): ThemePalette {
  return {
    bg: safeHex(palette?.bg, fallback.bg),
    surface: safeHex(palette?.surface, fallback.surface),
    sidebar: safeHex(palette?.sidebar, fallback.sidebar),
    accent: safeHex(palette?.accent, fallback.accent),
  };
}

/**
 * Generates the light- and dark-mode custom palette CSS overrides.
 * Placed after <Links /> in <head> so it always wins the cascade over bundled app.css.
 */
export function buildCustomThemeCss(appearance?: SiteAppearance | null): string | null {
  if (!appearance || appearance.mode !== "custom") return null;
  const light = normalizePalette(appearance.light, DEFAULT_LIGHT_PALETTE);
  const dark = normalizePalette(appearance.dark, DEFAULT_DARK_PALETTE);
  const lightCss = `html:not([data-theme="dark"]),:root:not([data-theme="dark"]){--bg:${light.bg};--bg-sunk:color-mix(in oklab,${light.bg} 94%,#000);--bg-muted:color-mix(in oklab,${light.bg} 89%,#000);--surface:${light.surface};--surface-2:${light.sidebar};--raised:${light.surface};--sidebar:${light.sidebar};--daybar:color-mix(in oklab,${light.bg} 95%,#000);--accent:${light.accent};--accent-ink:color-mix(in oklab,${light.accent} 85%,#000);--accent-soft:color-mix(in oklab,${light.accent} 10%,transparent);--accent-softer:color-mix(in oklab,${light.accent} 6%,transparent);}`;
  const darkCss = `html[data-theme="dark"],:root[data-theme="dark"]{--bg:${dark.bg};--bg-sunk:color-mix(in oklab,${dark.bg} 85%,#fff);--bg-muted:color-mix(in oklab,${dark.bg} 75%,#fff);--surface:${dark.surface};--surface-2:color-mix(in oklab,${dark.surface} 92%,#fff);--raised:color-mix(in oklab,${dark.surface} 88%,#fff);--sidebar:${dark.sidebar};--daybar:color-mix(in oklab,${dark.bg} 88%,#fff);--accent:${dark.accent};--accent-ink:color-mix(in oklab,${dark.accent} 85%,#fff);--accent-soft:color-mix(in oklab,${dark.accent} 12%,transparent);--accent-softer:color-mix(in oklab,${dark.accent} 6%,transparent);}`;
  return `${lightCss}\n${darkCss}`;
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
