import { useEffect, useState } from "react";
import { IconArrowUpRight } from "../icons";
import { useUiLocale } from "../../lib/ui-locale";

export interface PublicPromoSlot {
  slot_number: 1 | 2 | 3 | 4 | 5;
  badge: string;
  title: string;
  subtitle: string;
  url: string;
}

const ROTATE_INTERVAL_MS = 10_000;

/**
 * Renders one prominent, Carbon/IAB-proportioned (156px wide × 200px+ min height)
 * promotional card directly above the Sidebar More button.
 * - 0 active slots: hidden.
 * - 1 active slot: shown permanently (no dots, no timer).
 * - 2–5 active slots: cycles smoothly every 10s, pausing on hover/focus and respecting reduced motion.
 * Managed via /admin/promos.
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
      <div className="flex min-h-[200px] flex-col rounded-card border border-line border-t-2 border-t-accent bg-surface p-3 shadow-xs transition-colors hover:border-accent/60">
        <a
          key={active.slot_number}
          href={active.url}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer sponsored" : "sponsored"}
          className="group flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-block min-w-0 max-w-full truncate rounded-full bg-accent-soft px-2 py-0.5 text-ui-caption-sm font-semibold uppercase tracking-wide text-accent">
              {active.badge}
            </span>
            <IconArrowUpRight
              size={15}
              aria-hidden="true"
              className="shrink-0 text-ink-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
            />
          </div>
          <div className="mt-2.5 line-clamp-3 text-ui-body font-bold leading-[1.3] text-ink transition-colors group-hover:text-accent">
            {active.title}
          </div>
          {active.subtitle && (
            <div className="mt-1.5 line-clamp-4 text-ui-label leading-[1.4] text-ink-3">
              {active.subtitle}
            </div>
          )}
          <div className="mt-auto pt-3">
            <span className="inline-flex w-full items-center justify-center gap-1 rounded-control bg-accent-soft px-2.5 py-1.5 text-ui-caption font-semibold text-accent transition-colors group-hover:bg-accent group-hover:text-white">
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
                  className={`h-1.5 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                    current ? "w-4 bg-accent" : "w-1.5 bg-line-strong hover:bg-ink-4"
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
