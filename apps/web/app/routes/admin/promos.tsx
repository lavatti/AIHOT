import { SITE } from "@aihot/site";
import { useState } from "react";
import { useRevalidator } from "react-router";
import type { Route } from "./+types/promos";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { AdminPage, Button, Card, Input, Select } from "../../features/admin/ui";
import { useUiLocale } from "../../lib/ui-locale";

interface PromoSlot {
  slot_number: 1 | 2 | 3;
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
          <div className="mb-2 text-ui-caption text-ink-4">{isRu ? "Превью в сайдбаре" : "Sidebar preview"}</div>
          <div className="rounded-control border border-line bg-surface px-2.5 py-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-ui-micro-6 font-semibold uppercase tracking-wide text-accent">
                {draft.badge || "Featured"}
              </span>
              <span className="text-ui-micro-6 text-ink-4">Ad</span>
            </div>
            <div className="mt-0.5 truncate text-ui-caption font-medium text-ink">
              {draft.title || (isRu ? "Название курса / клуба" : "Course or club title")}
            </div>
            <div className="truncate text-ui-micro-6 text-ink-3">
              {draft.subtitle || (isRu ? "Короткий оффер" : "Short value line")}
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
      title={isRu ? "Рекламные слоты (3 окна)" : "Promo Slots (3 Sidebar Cards)"}
      subtitle={
        isRu
          ? "Управляйте 3 компактными карточками над кнопкой More в сайдбаре (курсы, клуб, инструменты). Все ссылки автоматически получают rel=\"noopener noreferrer sponsored\"."
          : "Manage the 3 compact promo cards displayed above the Sidebar More button (courses, club, tools). All links automatically emit rel=\"noopener noreferrer sponsored\"."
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
