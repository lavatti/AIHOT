import { SITE } from "@aihot/site";
import { Fragment, useState } from "react";
import { useSearchParams } from "react-router";
import { CATEGORY_KEYS, categoryLabelUi, type CategoryKey } from "@aihot/contracts/taxonomy";
import { RU_TAXONOMY } from "@aihot/contracts/locales/ru-taxonomy";
import type { Phrase, Translate } from "@aihot/contracts/i18n";
import { L, useT } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale";
import type { Route } from "./+types/selectbench-run";
import type { AdminSelectBenchCases, AdminSelectBenchDecision } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { bj, num, pct } from "../../features/admin/format";
import { AdminPage, Badge, Card, Empty, FilterChips, Select } from "../../features/admin/ui";
import { Link, useNavigate } from "../../lib/link";


export async function loader({ request, params }: Route.LoaderArgs) {
  return adminGet<AdminSelectBenchCases>(request, `/api/admin/selectbench/${encodeURIComponent(params.runId)}${new URL(request.url).search}`);
}

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.run.label ?? "SelectBench"} · ${SITE.name} Admin` }];

const GOLD: Record<string, [Phrase, "accent" | "muted" | "info"]> = {
  select: [L("应入选", "Should pick"), "accent"],
  reject: [L("不选", "Reject"), "muted"],
  either: [L("两可", "Either"), "info"],
};

function verdict(d: AdminSelectBenchDecision | undefined, gold: string, t: Translate) {
  if (!d) return <span className="text-ink-4">—</span>;
  if (d.decision === null) return <Badge tone="bad" title={d.error ?? undefined}>{t("失败", "Error")}</Badge>;
  const right = gold === "either" || d.decision === gold;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge tone={right ? (d.decision === "select" ? "ok" : "muted") : "bad"}>{d.decision === "select" ? t("入选", "Pick") : t("不选", "Reject")}</Badge>
      <span className="num text-ui-caption text-ink-3">{d.score ?? "—"}</span>
    </span>
  );
}

export default function SelectBenchRun({ loaderData: d }: Route.ComponentProps) {
  const t = useT();
  const uiLocale = useUiLocale();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const model = sp.get("model") ?? d.run.models[0]!;
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v);
    else next.delete(k);
    navigate(`?${next}`, { preventScrollReset: true });
  };
  return (
    <AdminPage
      title={d.run.label}
      subtitle={<>{bj(d.run.created_at, true)} · {d.run.split ?? "—"} · {t("{n} 条", "{n} items", { n: num(d.run.sample_size) })} · {t("提示 {v}", "Prompt {v}", { v: d.run.prompt_version ?? t("未记录", "Not recorded") })} · <Link className="text-accent" to="/admin/selectbench">{t("全部运行", "All runs")}</Link></>}
    >
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {d.run.models.map((m) => {
          const s = d.run.summary[m] ?? {};
          return (
            <button type="button" aria-pressed={m === model} key={m} onClick={() => set("model", m)} className={`rounded-panel p-4 text-left ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${m === model ? "bg-accent-softer ring-accent/40" : "bg-surface ring-line hover:bg-bg-sunk/60"}`}>
              <div className="text-ui-label-lg font-semibold text-ink">{m}</div>
              <div className="num mt-1.5 text-ui-heading-lg-sm font-semibold tracking-tight text-ink">{t("有效输出 F1", "Valid F1")} {pct(s.f1)}</div>
              <div className="num mt-0.5 text-ui-caption text-ink-3">{t("有效输出准确", "Valid acc")} {pct(s.accuracy)} · {t("覆盖", "Cov")} {pct(s.coverage)} · {t("完整准确", "Full acc")} {pct(s.completeAccuracy)}</div>
              <div className="num mt-0.5 text-ui-caption text-ink-3">{t("精确", "Prec")} {pct(s.precision)} · {t("召回", "Rec")} {pct(s.recall)} · {t("金标入选", "Gold pick")} {pct(s.goldSelectRate)}</div>
              <div className="num mt-0.5 text-ui-caption text-ink-4">{t("误选", "FP")} {s.fp ?? "—"} · {t("漏选", "FN")} {s.fn ?? "—"} · {s.decisiveErrors !== undefined ? <>{t("决定失败", "Decisive err")} {s.decisiveErrors}{s.eitherErrors ? ` · ${t("两可失败", "Either err")} ${s.eitherErrors}` : ""}</> : <>{t("失败", "Error")} {s.errors ?? 0}</>}</div>
            </button>
          );
        })}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <FilterChips
          param="outcome"
          options={[
            { value: "", label: t("全部", "All") },
            { value: "fp", label: t("误选", "False positive") },
            { value: "fn", label: t("漏选", "False negative") },
            { value: "tp", label: t("选对", "True positive") },
            { value: "tn", label: t("正确不选", "True negative") },
            { value: "either", label: t("两可", "Either") },
            { value: "error", label: t("失败", "Error") },
          ]}
        />
        <Select className="!w-auto" aria-label={t("样本分层", "Sample stratum")} value={sp.get("stratum") ?? ""} onChange={(e) => set("stratum", e.target.value || null)}>
          <option value="">{t("全部分层", "All strata")}</option>
          {d.strata.map((s) => <option key={s.stratum ?? "none"} value={s.stratum ?? ""}>{s.stratum ?? t("未分层", "Unstratified")} ({s.n})</option>)}
        </Select>
        <label className="inline-flex items-center gap-2 text-ui-label text-ink-2">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={sp.get("disagree") === "1"} onChange={(e) => set("disagree", e.target.checked ? "1" : null)} />
          {t("只看模型之间有分歧的", "Disagreements only")}
        </label>
        <span className="text-ui-caption-lg text-ink-4">{d.rows.length === 400 ? t("仅显示前 400 条", "Showing first 400") : t("{n} 条", "{n} items", { n: d.rows.length })} · {t("筛选按 {model}", "Filtered by {model}", { model })}</span>
      </div>
      <Card pad={false}>
        {d.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-ui-label">
              <thead>
                <tr className="border-b border-line text-left text-ui-caption text-ink-3">
                  <th className="px-3 py-2 font-medium">{t("样本", "Sample")}</th>
                  <th className="px-3 py-2 font-medium">{t("金标", "Gold")}</th>
                  {d.run.models.map((m) => <th key={m} className="px-3 py-2 font-medium">{m}</th>)}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <Fragment key={r.case_id}>
                    <tr className="cursor-pointer border-b border-line/70 hover:bg-bg-sunk/50" onClick={() => setOpen(open === r.case_id ? null : r.case_id)}>
                      <td className="max-w-[420px] px-3 py-2.5">
                        <div className="line-clamp-2 text-ink">{r.title}</div>
                        <div className="mt-0.5 text-ui-caption-md text-ink-4">{r.stratum ?? "—"} · {r.case_id}</div>
                      </td>
                      <td className="px-3 py-2.5"><Badge tone={GOLD[r.gold]?.[1] ?? "muted"}>{GOLD[r.gold] ? t(GOLD[r.gold][0]) : r.gold}</Badge></td>
                      {d.run.models.map((m) => <td key={m} className="px-3 py-2.5">{verdict(r.by_model[m], r.gold, t)}</td>)}
                    </tr>
                    {open === r.case_id && (
                      <tr className="border-b border-line/70 bg-bg-sunk/40">
                        <td colSpan={2 + d.run.models.length} className="px-3 py-3">
                          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {d.run.models.map((m) => {
                              const x = r.by_model[m];
                              const cat = x?.category && (CATEGORY_KEYS as readonly string[]).includes(x.category) ? categoryLabelUi(x.category as CategoryKey, uiLocale, RU_TAXONOMY) : x?.category;
                              return (
                                <div key={m} className="rounded-control bg-surface p-3 ring-1 ring-line">
                                  <div className="mb-1 flex items-center justify-between text-ui-caption text-ink-3"><span className="font-medium text-ink-2">{m}</span>{cat && <span>{cat}</span>}</div>
                                  <div className="text-ui-caption-lg leading-relaxed text-ink-2">{x?.error ?? x?.reason ?? t("（没有理由）", "(No reason)")}</div>
                                  <div className="mt-1 text-ui-caption-md text-ink-4">{t("相关性", "Relevance")} {x?.relevance ?? "—"}{x?.receiptId ? ` · ${t("回执 #{id}", "Receipt #{id}", { id: x.receiptId })}` : ""}</div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>{t("没有符合条件的样本", "No matching samples")}</Empty>
        )}
      </Card>
    </AdminPage>
  );
}
