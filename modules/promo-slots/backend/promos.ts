import { audit } from "@aihot/backend/audit";
import { sql } from "@aihot/backend/db";

export interface PromoSlotRow {
  slot_number: 1 | 2 | 3 | 4 | 5;
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  url: string;
  locale: "all" | "en" | "ru" | "zh";
  updated_at: string;
}

/** Validates safe promo target URLs (https://, http://, or site-relative /path). */
export function isSafePromoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function filterEnabledPromos(rows: readonly PromoSlotRow[], locale?: string): PromoSlotRow[] {
  const norm = locale === "ru" || locale === "zh" || locale === "en" ? locale : "en";
  return rows
    .filter((r) => r.enabled && r.title.trim().length > 0 && r.url.trim().length > 0 && isSafePromoUrl(r.url))
    .filter((r) => r.locale === "all" || r.locale === norm)
    .sort((a, b) => a.slot_number - b.slot_number);
}

export async function ensurePromoSlotsSeeded(): Promise<void> {
  await sql`
    INSERT INTO promo_slots (slot_number, enabled, badge, title, subtitle, url, locale)
    VALUES
      (1, false, 'Course', '', '', '', 'all'),
      (2, false, 'Club', '', '', '', 'all'),
      (3, false, 'Offer', '', '', '', 'all'),
      (4, false, 'Tool', '', '', '', 'all'),
      (5, false, 'Event', '', '', '', 'all')
    ON CONFLICT (slot_number) DO NOTHING
  `;
}

export async function listAllPromoSlots(): Promise<PromoSlotRow[]> {
  await ensurePromoSlotsSeeded();
  return sql<PromoSlotRow[]>`
    SELECT slot_number, enabled, badge, title, subtitle, url, locale, updated_at::text AS updated_at
    FROM promo_slots
    ORDER BY slot_number ASC
  `;
}

export async function listPublicPromoSlots(locale?: string): Promise<PromoSlotRow[]> {
  const rows = await listAllPromoSlots();
  return filterEnabledPromos(rows, locale);
}

export async function updatePromoSlot(
  slotNumber: 1 | 2 | 3 | 4 | 5,
  input: { enabled: boolean; badge: string; title: string; subtitle: string; url: string; locale: "all" | "en" | "ru" | "zh" },
  actor: string,
  requestId?: string,
): Promise<PromoSlotRow> {
  if (!isSafePromoUrl(input.url)) {
    throw new Error("Unsafe promo URL: only https://, http://, or relative /path allowed");
  }
  const [saved] = await sql<PromoSlotRow[]>`
    INSERT INTO promo_slots (slot_number, enabled, badge, title, subtitle, url, locale, updated_at)
    VALUES (
      ${slotNumber},
      ${input.enabled},
      ${input.badge.trim().slice(0, 24)},
      ${input.title.trim().slice(0, 60)},
      ${input.subtitle.trim().slice(0, 90)},
      ${input.url.trim().slice(0, 500)},
      ${input.locale},
      now()
    )
    ON CONFLICT (slot_number) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      badge = EXCLUDED.badge,
      title = EXCLUDED.title,
      subtitle = EXCLUDED.subtitle,
      url = EXCLUDED.url,
      locale = EXCLUDED.locale,
      updated_at = now()
    RETURNING slot_number, enabled, badge, title, subtitle, url, locale, updated_at::text AS updated_at
  `;
  await audit(
    actor,
    "promo_slot.update",
    `promo:${slotNumber}`,
    `Updated sidebar promo slot ${slotNumber}`,
    null,
    { enabled: saved!.enabled, badge: saved!.badge, title: saved!.title, locale: saved!.locale },
    requestId ? { requestId } : undefined,
  );
  return saved!;
}
