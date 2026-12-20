import { beijingDate, beijingTime, beijingWeekday, monthDay as engineMonthDay, monthDayEn, weekdayEn } from "@aihot/contracts/time";
import { uiTranslator, zh, type UiLocale } from "./i18n.ts";

function intlDate(date: string, opts: Intl.DateTimeFormatOptions, localeTag: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(localeTag, { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)));
}

/**
 * "9月28日" / "Nov 28" of a calendar date (YYYY-MM-DD). A day of another year than `now` (Beijing) carries its year, so
 * an archived item is not read as this year's: "2019年2月19日", "Feb 19, 2019". The engine's monthDay does this only when given today.
 */
export function monthDay(date: string, now: number = Date.now(), locale: UiLocale = "zh"): string {
  if (locale === "zh") return engineMonthDay(date, beijingDate(now));
  if (locale === "ru") {
    const sameYear = date.slice(0, 4) === beijingDate(now).slice(0, 4);
    return intlDate(date, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }, "ru-RU");
  }
  return monthDayEn(date, beijingDate(now));
}

/** A list cut into runs of the same Beijing day, in the list's own order. */
export function byBeijingDay<T>(list: readonly T[], at: (entry: T) => string): Array<{ day: string; entries: T[] }> {
  const days: Array<{ day: string; entries: T[] }> = [];
  for (const entry of list) {
    const day = beijingDate(at(entry));
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

/** "周六" / "Sat" of a calendar date (YYYY-MM-DD). */
export function weekdayShort(date: string, locale: UiLocale = "zh"): string {
  if (locale === "zh") return beijingWeekday(date).replace(zh("星期"), zh("周"));
  if (locale === "ru") return intlDate(date, { weekday: "short" }, "ru-RU");
  return weekdayEn(date).slice(0, 3);
}

/** "星期六" / "Saturday" of a calendar date (YYYY-MM-DD). */
export function weekdayLong(date: string, locale: UiLocale = "zh"): string {
  if (locale === "zh") return beijingWeekday(date);
  if (locale === "ru") return intlDate(date, { weekday: "long" }, "ru-RU");
  return weekdayEn(date);
}

export function relativeTime(iso: string, now = Date.now(), locale: UiLocale = "zh"): string {
  return timeAgo(iso, now, locale) ?? beijingDate(iso);
}

/** "3 天前" / "3d ago" while that is under a month, else null: beside a full time, the date it would fall back to says nothing new. */
export function timeAgo(iso: string, now = Date.now(), locale: UiLocale = "zh"): string | null {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (locale === "ru") {
    if (s < 60) return "только что";
    const m = Math.round(s / 60);
    if (m < 60) return `${m} мин. назад`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} ч. назад`;
    const d = Math.round(h / 24);
    return d < 30 ? `${d} дн. назад` : null;
  }
  const t = uiTranslator(locale);
  if (s < 60) return t("刚刚", "just now");
  const m = Math.round(s / 60);
  if (m < 60) return t(`${m} 分钟前`, `${m}m ago`);
  const h = Math.round(m / 60);
  if (h < 24) return t(`${h} 小时前`, `${h}h ago`);
  const d = Math.round(h / 24);
  return d < 30 ? t(`${d} 天前`, `${d}d ago`) : null;
}

export function fullDateTime(iso: string): string {
  return `${beijingDate(iso)} ${beijingTime(iso)}`;
}

/** "9月24日 10:51" / "Sep 24, 10:51" (Beijing, carrying the year on archived dates), for lists that span days. */
export function monthDayTime(iso: string, locale: UiLocale = "zh"): string {
  const date = monthDay(beijingDate(iso), undefined, locale);
  return locale === "zh" ? `${date} ${beijingTime(iso)}` : `${date}, ${beijingTime(iso)}`;
}

/** A count as the page's language writes it: 1240 in Chinese, 1,240 in English. */
export function formatCount(n: number, locale: UiLocale = "zh"): string {
  return locale === "zh" ? String(n) : n.toLocaleString(locale === "ru" ? "ru-RU" : "en-US");
}

export function sourceInitial(name: string): string {
  const s = name.replace(/^[^\p{L}\p{N}]+/u, "");
  return (s[0] ?? "A").toUpperCase();
}
