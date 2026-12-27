import { SITE } from "@aihot/site";
import { useEffect, useState } from "react";
import { useRevalidator } from "react-router";
import type { Route } from "./+types/promos";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { AdminPage, Button, Card, Input, Select } from "../../features/admin/ui";
import { useUiLocale } from "../../lib/ui-locale";
import { isHexColor, isLightBackground, PROMO_THEME_LIST, resolvePromoTheme, type PromoThemeId } from "../../components/shell/promo-themes";

interface PromoSlot {
  slot_number: 1 | 2 | 3 | 4 | 5;
  enabled: boolean;
  badge: string;
  highlight: string;
  theme: PromoThemeId;
  bg_hex: string;
  title: string;
  subtitle: string;
  url: string;
  locale: "all" | "en" | "ru" | "zh";
  updated_at: string;
}

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<{ slots: PromoSlot[] }>(request, "/api/admin/promos");
}

export const meta: Route.MetaFunction = () => [{ title: `Promo Slots · ${SITE.name} Admin` }];

function PromoCard({ initial }: { initial: PromoSlot }) {
  const isRu = useUiLocale() === "ru";
  const revalidator = useRevalidator();
  const { run, pending } = useAdminAction();
  const [draft, setDraft] = useState(initial);

  useEffect(() => {
    setDraft(initial);
  }, [initial]);

  const label = isRu ? `Слот ${initial.slot_number}` : `Slot ${initial.slot_number}`;
  const theme = resolvePromoTheme(draft.theme);
  const customHex = isHexColor(draft.bg_hex) ? draft.bg_hex.trim() : null;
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
      ? "bg-neutral-950 text-white"
      : "bg-white text-neutral-950"
    : theme.ctaClass;

  return (
    <Card title={`${label} ${draft.enabled ? (isRu ? "· Активен" : "· Live") : (isRu ? "· Выключен" : "· Off")}`}>
      <div className="grid gap-5 lg:grid-cols-[1fr_190px]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-ui-body-sm text-ink">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="size-4 accent-accent"
              />
              <span>{isRu ? "Показывать над кнопкой More" : "Show above More button"}</span>
            </label>
            <Select
              aria-label={`${label} locale`}
              className="!w-auto"
              value={draft.locale}
              onChange={(e) => setDraft({ ...draft, locale: e.target.value as PromoSlot["locale"] })}
            >
              <option value="all">{isRu ? "Все языки" : "All locales"}</option>
              <option value="en">EN</option>
              <option value="ru">RU</option>
              <option value="zh">ZH</option>
            </Select>
          </div>

          <div>
            <div className="mb-1.5 text-ui-caption text-ink-3">{isRu ? "Цветовая тема карточки" : "Card color theme"}</div>
            <div className="flex flex-wrap gap-1.5">
              {PROMO_THEME_LIST.map((opt) => {
                const selected = !customHex && draft.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDraft({ ...draft, theme: opt.id, bg_hex: "" })}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-ui-caption transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                      selected
                        ? "border-accent bg-accent-soft font-semibold text-accent"
                        : "border-line bg-surface text-ink-2 hover:border-accent/50"
                    }`}
                  >
                    <span
                      className="size-3 rounded-full border border-black/15"
                      style={{ backgroundColor: opt.swatchHex }}
                      aria-hidden="true"
                    />
                    {isRu ? opt.labelRu : opt.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "Бейдж" : "Badge"}</label>
              <Input
                aria-label={`${label} badge`}
                value={draft.badge}
                maxLength={24}
                onChange={(e) => setDraft({ ...draft, badge: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "Акцент (-30%, NEW)" : "Highlight (-30%, NEW)"}</label>
              <Input
                aria-label={`${label} highlight`}
                value={draft.highlight ?? ""}
                maxLength={12}
                placeholder="-30%"
                onChange={(e) => setDraft({ ...draft, highlight: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "Свой фон (#RRGGBB)" : "Custom BG (#RRGGBB)"}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${label} color picker`}
                  value={isHexColor(draft.bg_hex) ? draft.bg_hex : "#4f46e5"}
                  onChange={(e) => setDraft({ ...draft, bg_hex: e.target.value })}
                  className="h-9 w-10 shrink-0 cursor-pointer rounded border border-line bg-transparent p-0.5"
                />
                <Input
                  aria-label={`${label} custom hex`}
                  value={draft.bg_hex ?? ""}
                  maxLength={7}
                  placeholder="#4f46e5"
                  onChange={(e) => setDraft({ ...draft, bg_hex: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "Заголовок (до 60 симв.)" : "Title (max 60 chars)"}</label>
            <Input
              aria-label={`${label} title`}
              value={draft.title}
              maxLength={60}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "Короткое описание (до 90 симв.)" : "Subtitle (max 90 chars)"}</label>
            <Input
              aria-label={`${label} subtitle`}
              value={draft.subtitle}
              maxLength={90}
              onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "URL лендинга (https://... или /path)" : "Target URL (https://... or /path)"}</label>
            <Input
              aria-label={`${label} URL`}
              value={draft.url}
              maxLength={500}
              placeholder="https://artanovskaya.com/..."
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            />
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              tone="primary"
              busy={pending === `promo-${initial.slot_number}`}
              onClick={async () => {
                const res = await run("PUT", `/api/admin/promos/${initial.slot_number}`, {
                  enabled: draft.enabled,
                  badge: draft.badge || "Featured",
                  highlight: draft.highlight ?? "",
                  theme: draft.theme || "indigo",
                  bg_hex: draft.bg_hex ?? "",
                  title: draft.title,
                  subtitle: draft.subtitle,
                  url: draft.url,
                  locale: draft.locale,
                }, {
                  label: `promo-${initial.slot_number}`,
                  success: isRu ? `Слот ${initial.slot_number} сохранён` : `Slot ${initial.slot_number} saved`,
                });
                if (res) revalidator.revalidate();
              }}
            >
              {isRu ? "Сохранить" : "Save"}
            </Button>
            {customHex && (
              <Button
                size="sm"
                onClick={() => setDraft({ ...draft, bg_hex: "" })}
              >
                {isRu ? "Сбросить свой цвет" : "Reset custom color"}
              </Button>
            )}
          </div>
        </div>

        <div className="rounded-control border border-dashed border-line bg-bg p-3">
          <div className="mb-2 text-ui-caption text-ink-4">{isRu ? "Превью (156 × 200+ px)" : "Preview (156 × 200+ px)"}</div>
          <div
            style={customHex ? { backgroundColor: customHex } : undefined}
            className={`flex min-h-[200px] flex-col rounded-card border p-3 shadow-sm ${cardClasses}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`inline-block min-w-0 max-w-full truncate rounded-full px-2 py-0.5 text-ui-caption-sm font-semibold uppercase tracking-wide ${badgeClasses}`}>
                {draft.badge || "Featured"}
              </span>
              <span className="text-ui-caption opacity-80" aria-hidden="true">↗</span>
            </div>
            {draft.highlight && (
              <div className={`mt-2 text-ui-heading-sm font-black leading-none tracking-tight tabular-nums ${highlightClasses}`}>
                {draft.highlight}
              </div>
            )}
            <div className={`${draft.highlight ? "mt-1.5" : "mt-2.5"} line-clamp-3 text-ui-body font-bold leading-[1.28] ${titleClasses}`}>
              {draft.title || (isRu ? "Название акции, курса или клуба" : "Offer, course, or club title")}
            </div>
            <div className={`mt-1.5 line-clamp-4 text-ui-label leading-[1.38] ${subtitleClasses}`}>
              {draft.subtitle || (isRu ? "Короткий оффер или скидка" : "Short value line or discount")}
            </div>
            <div className="mt-auto pt-3">
              <span className={`inline-flex w-full items-center justify-center rounded-control px-2.5 py-1.5 text-ui-caption font-semibold ${ctaClasses}`}>
                {isRu ? "Подробнее ↗" : "Learn more ↗"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function AdminPromosPage({ loaderData }: Route.ComponentProps) {
  const isRu = useUiLocale() === "ru";
  return (
    <AdminPage
      title={isRu ? "Промо-кабинет (до 5 карточек)" : "Promo Studio (Up to 5 Cards)"}
      subtitle={
        isRu
          ? "Выбирайте выразительную цветовую тему или свой цвет (#RRGGBB) с авто-контрастом WCAG, крупный акцент (-30%, NEW, LIVE) и текст. Над кнопкой More показывается одна заметная карточка 156×200+ px (2–5 слотов меняются каждые 10 сек)."
          : "Pick a bold color theme or custom #RRGGBB with auto WCAG contrast, a highlight callout (-30%, NEW, LIVE), and copy. One prominent 156×200+ px card renders above More (2–5 slots cycle every 10s)."
      }
    >
      <div className="space-y-4">
        {loaderData.slots.map((slot) => (
          <PromoCard key={slot.slot_number} initial={slot} />
        ))}
      </div>
    </AdminPage>
  );
}
