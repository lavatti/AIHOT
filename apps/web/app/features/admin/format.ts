// Admin display helpers: Beijing wall-clock times, relative ages, compact numbers.
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import type { Translate } from "@aihot/contracts/i18n";

export function bj(iso: string | Date | null | undefined, withYear = false): string {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return "—";
  const date = beijingDate(iso);
  return `${withYear ? date : date.slice(5)} ${beijingTime(iso)}`;
}

export function ago(iso: string | Date | null | undefined, now = Date.now(), t?: Translate): string {
  const tr = t ?? ((_zh: string, en: string, p?: Record<string, string | number>) => p ? en.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? "")) : en);
  if (!iso) return tr("从未", "Never");
  const ms = now - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "—";
  const future = ms < 0;
  const a = Math.abs(ms);
  const s = Math.max(1, Math.round(a / 1000));
  const m = Math.round(a / 60_000);
  const h = Math.round(a / 3600_000);
  const d = Math.round(a / 86400_000);
  const text =
    a < 60_000 ? tr("{n} 秒", "{n}s", { n: s })
    : a < 3600_000 ? tr("{n} 分钟", "{n}m", { n: m })
    : a < 86400_000 ? tr("{n} 小时", "{n}h", { n: h })
    : tr("{n} 天", "{n}d", { n: d });
  return future ? tr("{text}后", "in {text}", { text }) : tr("{text}前", "{text} ago", { text });
}

export function num(n: number | string | null | undefined, digits = 0): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function money(n: number | string | null | undefined, currency = "CNY"): string {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  const sign = currency === "USD" ? "$" : "¥";
  return `${sign}${v.toLocaleString("zh-CN", { maximumFractionDigits: v < 10 ? 3 : 2, minimumFractionDigits: 2 })}`;
}

export function duration(from: string | null, to: string | null): string {
  if (!from || !to) return "—";
  const ms = new Date(to).getTime() - new Date(from).getTime();
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 60_000)}m`;
}

export function pct(v: number | null | undefined, digits = 1): string {
  return v === undefined || v === null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(digits)}%`;
}

/** Resolves an audit/approval/run subject (`kind:id`) into an Admin route when one exists. */
export function resolveSubjectUrl(subject: string | null | undefined): string | null {
  if (!subject) return null;
  const idx = subject.indexOf(":");
  if (idx <= 0) return null;
  const prefix = subject.slice(0, idx);
  const id = subject.slice(idx + 1);
  if (!id) return null;
  switch (prefix) {
    case "source": return `/admin/sources/${encodeURIComponent(id)}`;
    case "article":
    case "content": return `/admin/content/${encodeURIComponent(id)}`;
    case "capability": return "/admin/models";
    case "group":
    case "receipt": return "/admin/runs";
    case "feedback": return "/admin/feedback";
    case "story": return "/admin/content";
    case "token": return "/admin/iam/tokens";
    case "budget":
    case "notify_target": return "/admin/settings";
    default: return null;
  }
}
