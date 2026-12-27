import { useEffect, useState } from "react";
import { useUiLocale } from "../../lib/ui-locale";

export interface PublicPromoSlot {
  slot_number: 1 | 2 | 3;
  badge: string;
  title: string;
  subtitle: string;
  url: string;
}

/**
 * Renders up to 3 compact, non-intrusive promotional/sponsored slots directly
 * above the Sidebar More button. Managed via /admin/promos (0 slots shown when disabled).
 */
export function SidebarPromoSlots() {
  const uiLocale = useUiLocale();
  const [slots, setSlots] = useState<PublicPromoSlot[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/promos?locale=${encodeURIComponent(uiLocale)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ slots?: PublicPromoSlot[] }>) : null))
      .then((data) => {
        if (Array.isArray(data?.slots)) setSlots(data.slots.slice(0, 3));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [uiLocale]);

  if (slots.length === 0) return null;

  return (
    <div className="space-y-1.5 px-1 pb-1" aria-label={uiLocale === "ru" ? "Партнёрские предложения" : "Featured offers"}>
      {slots.map((slot) => {
        const isExternal = /^https?:\/\//i.test(slot.url);
        return (
          <a
            key={slot.slot_number}
            href={slot.url}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer sponsored" : "sponsored"}
            className="block rounded-control border border-line bg-surface/80 px-2.5 py-2 transition-colors hover:border-accent/50 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-ui-micro-6 font-semibold uppercase tracking-wide text-accent">
                {slot.badge}
              </span>
              <span className="text-ui-micro-6 text-ink-4">Ad</span>
            </div>
            <div className="mt-0.5 truncate text-ui-caption font-medium text-ink">
              {slot.title}
            </div>
            {slot.subtitle && (
              <div className="truncate text-ui-micro-6 text-ink-3">
                {slot.subtitle}
              </div>
            )}
          </a>
        );
      })}
    </div>
  );
}
