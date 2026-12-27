import { SITE } from "@aihot/site";
import { useEffect, useState } from "react";
import { useRevalidator } from "react-router";
import type { Route } from "./+types/promos";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { AdminPage, Button, Card, Input, Select } from "../../features/admin/ui";
import { useUiLocale } from "../../lib/ui-locale";

interface PromoSlot {
  slot_number: 1 | 2 | 3 | 4 | 5;
  enabled: boolean;
  badge: string;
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

  return (
    <Card title={`${label} ${draft.enabled ? (isRu ? "· Активен" : "· Live") : (isRu ? "· Выключен" : "· Off")}`}>
      <div className="grid gap-4 lg:grid-cols-[1fr_200px]">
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-ui-caption text-ink-3">{isRu ? "Бейдж (Course / Club / Tool)" : "Badge"}</label>
              <Input
                aria-label={`${label} badge`}
                value={draft.badge}
                maxLength={24}
                onChange={(e) => setDraft({ ...draft, badge: e.target.value })}
              />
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

          <div>
            <Button
              size="sm"
              tone="primary"
              busy={pending === `promo-${initial.slot_number}`}
              onClick={async () => {
                const res = await run("PUT", `/api/admin/promos/${initial.slot_number}`, {
                  enabled: draft.enabled,
                  badge: draft.badge || "Featured",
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
          </div>
        </div>

        <div className="rounded-control border border-dashed border-line bg-bg p-3">
          <div className="mb-2 text-ui-caption text-ink-4">{isRu ? "Превью (156 × 200+ px)" : "Preview (156 × 200+ px)"}</div>
          <div className="flex min-h-[200px] flex-col rounded-card border border-line border-t-2 border-t-accent bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block min-w-0 max-w-full truncate rounded-full bg-accent-soft px-2 py-0.5 text-ui-caption-sm font-semibold uppercase tracking-wide text-accent">
                {draft.badge || "Featured"}
              </span>
              <span className="text-ui-caption text-ink-4" aria-hidden="true">↗</span>
            </div>
            <div className="mt-2.5 line-clamp-3 text-ui-body font-bold leading-[1.3] text-ink">
              {draft.title || (isRu ? "Название акции, курса или клуба" : "Offer, course, or club title")}
            </div>
            <div className="mt-1.5 line-clamp-4 text-ui-label leading-[1.4] text-ink-3">
              {draft.subtitle || (isRu ? "Короткий оффер или скидка" : "Short value line or discount")}
            </div>
            <div className="mt-auto pt-3">
              <span className="inline-flex w-full items-center justify-center rounded-control bg-accent-soft px-2.5 py-1.5 text-ui-caption font-semibold text-accent">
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
      title={isRu ? "Промо-слоты (до 5, карусель в сайдбаре)" : "Promo Slots (Up to 5, Rotating Card)"}
      subtitle={
        isRu
          ? "Над кнопкой More отображается одно заметное окно 156×200+ px (формат Carbon/IAB): 1 активный слот показывается постоянно, 2–5 слотов меняются по кругу каждые 10 секунд (пауза при наведении и фокусе). Внешние ссылки получают rel=\"noopener noreferrer sponsored\", внутренние — rel=\"sponsored\"."
          : "One prominent 156×200+ px card (Carbon/IAB style) renders above the Sidebar More button: 1 active slot stays fixed, 2–5 slots rotate every 10 seconds (pause on hover/focus). External links emit rel=\"noopener noreferrer sponsored\", internal links emit rel=\"sponsored\"."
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
