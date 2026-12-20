import { longDateEn } from "@aihot/contracts/time";
import { uiTranslator, type UiLocale } from "../../lib/i18n";
import { weekdayShort } from "../../lib/format";

/** Release notes carry a little Markdown: **bold** runs. */
export function Inline({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-ink-2">{part}</b> : part))}</>;
}

export function dateHeading(date: string, locale: UiLocale): { label: string; weekday: string } {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = uiTranslator(locale);
  const label = locale === "ru"
    ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)))
    : t(`${y} 年 ${m} 月 ${d} 日`, longDateEn(date));
  return { label, weekday: weekdayShort(date, locale) };
}
