import { useEffect, useState } from "react";
import { IconArrowUpRight } from "../icons";
import { useUiLocale } from "../../lib/ui-locale";
import { isHexColor, isLightBackground, resolvePromoTheme, type PromoThemeId } from "./promo-themes";

export interface PublicPromoSlot {
  slot_number: 1 | 2 | 3 | 4 | 5;
  badge: string;
  highlight?: string;
  theme?: PromoThemeId;
  bg_hex?: string;
  title: string;
  subtitle: string;
  url: string;
}

const ROTATE_INTERVAL_MS = 10_000;

/**
 * Renders one expressive, Carbon/IAB-proportioned (156px wide × 200px+ min height)
 * promotional card directly above the Sidebar More button.
 * Supports per-slot color themes (or custom #RRGGBB with auto WCAG contrast) and an optional highlight callout (-30%, LIVE, NEW).
 */
export function SidebarPromoSlots() {
  const uiLocale = useUiLocale();
  const [slots, setSlots] = useState<PublicPromoSlot[]>([]);
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/promos?locale=${encodeURIComponent(uiLocale)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ slots?: PublicPromoSlot[] }>) : null))
      .then((data) => {
        if (Array.isArray(data?.slots)) {
          setSlots(data.slots.slice(0, 5));
          setIndex(0);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [uiLocale]);

  useEffect(() => {
    if (slots.length <= 1 || paused) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slots.length);
    }, ROTATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [slots.length, paused]);

  if (slots.length === 0) return null;

  const active = slots[index % slots.length] ?? slots[0]!;
  const isExternal = /^https?:\/\//i.test(active.url);
  const theme = resolvePromoTheme(active.theme);
  const customHex = isHexColor(active.bg_hex) ? active.bg_hex.trim() : null;
  const customLight = customHex ? isLightBackground(customHex) : false;

  const cardClasses = customHex
    ? customLight
      ? "border-black/15 text-neutral-950"
      : "border-white/20 text-white"
    : theme.cardClass;
  const badgeClasses = customHex
    ? customLight
      ? "bg-neutral-950/15 text-neutral-950"
      : "bg-white/20 text-white"
    : theme.badgeClass;
  const titleClasses = customHex ? (customLight ? "text-neutral-950" : "text-white") : theme.titleClass;
  const subtitleClasses = customHex ? (customLight ? "text-neutral-900/85" : "text-white/90") : theme.subtitleClass;
  const highlightClasses = customHex ? (customLight ? "text-neutral-950" : "text-amber-200") : theme.highlightClass;
  const ctaClasses = customHex
    ? customLight
      ? "bg-neutral-950 text-white group-hover:bg-neutral-800"
      : "bg-white text-neutral-950 group-hover:bg-white/90"
    : theme.ctaClass;
  const dotActiveClasses = customHex ? (customLight ? "w-4 bg-neutral-950" : "w-4 bg-white") : theme.dotActiveClass;
  const dotIdleClasses = customHex
    ? customLight
      ? "w-1.5 bg-neutral-950/35 hover:bg-neutral-950/60"
      : "w-1.5 bg-white/40 hover:bg-white/70"
    : theme.dotIdleClass;
  const iconClasses = customHex
    ? customLight
      ? "text-neutral-900/75 group-hover:text-neutral-950"
      : "text-white/80 group-hover:text-white"
    : theme.iconClass;

  return (
    <section
      className="w-full pb-1"
      aria-label={uiLocale === "ru" ? "Предложения и акции" : "Featured offers"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <div
        style={customHex ? { backgroundColor: customHex } : undefined}
        className={`flex min-h-[200px] flex-col rounded-card border p-3 shadow-sm transition-all ${cardClasses}`}
      >
        <a
          key={active.slot_number}
          href={active.url}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer sponsored" : "sponsored"}
          className="group flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-block min-w-0 max-w-full truncate rounded-full px-2 py-0.5 text-ui-caption-sm font-semibold uppercase tracking-wide ${badgeClasses}`}>
              {active.badge}
            </span>
            <IconArrowUpRight
              size={15}
              aria-hidden="true"
              className={`shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${iconClasses}`}
            />
          </div>
          {active.highlight && (
            <div className={`mt-2 text-ui-heading-sm font-black leading-none tracking-tight tabular-nums ${highlightClasses}`}>
              {active.highlight}
            </div>
          )}
          <div className={`${active.highlight ? "mt-1.5" : "mt-2.5"} line-clamp-3 text-ui-body font-bold leading-[1.28] ${titleClasses}`}>
            {active.title}
          </div>
          {active.subtitle && (
            <div className={`mt-1.5 line-clamp-4 text-ui-label leading-[1.38] ${subtitleClasses}`}>
              {active.subtitle}
            </div>
          )}
          <div className="mt-auto pt-3">
            <span className={`inline-flex w-full items-center justify-center gap-1 rounded-control px-2.5 py-1.5 text-ui-caption font-semibold transition-colors ${ctaClasses}`}>
              {uiLocale === "ru" ? "Подробнее" : "Learn more"}
              <IconArrowUpRight size={13} aria-hidden="true" />
            </span>
          </div>
        </a>
        {slots.length > 1 && (
          <div
            className="mt-2.5 flex items-center justify-center gap-1.5"
            role="group"
            aria-label={uiLocale === "ru" ? "Переключение предложений" : "Switch featured offer"}
          >
            {slots.map((slot, i) => {
              const current = i === index % slots.length;
              return (
                <button
                  key={slot.slot_number}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={
                    uiLocale === "ru"
                      ? `Показать предложение ${i + 1}: ${slot.title}`
                      : `Show offer ${i + 1}: ${slot.title}`
                  }
                  aria-current={current ? "true" : undefined}
                  className={`h-1.5 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                    current ? dotActiveClasses : dotIdleClasses
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
