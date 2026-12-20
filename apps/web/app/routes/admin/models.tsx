import { useState } from "react";
import type { Route } from "./+types/models";
import type { AdminModels } from "@aihot/contracts/admin";
import { SITE } from "@aihot/site";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, money, num } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, DataTable, Empty, Field, FilterChips, ReasonDialog, Select } from "../../features/admin/ui";
import { Link } from "../../lib/link";
import { L, useT } from "../../lib/i18n";
import type { Phrase } from "@aihot/contracts/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  const days = new URL(request.url).searchParams.get("days") ?? "7";
  return adminGet<AdminModels>(request, `/api/admin/models?days=${encodeURIComponent(days)}`);
}

export const meta: Route.MetaFunction = () => [{ title: `Models & Eval · ${SITE.name} Admin` }];

const SOURCE_LABEL: Record<"admin" | "env" | "default", Phrase> = {
  admin: L("后台切换", "Admin override"),
  env: L("环境变量", "Env var"),
  default: L("代码默认", "Code default"),
};

/** A cost the provider did not report and no price covers. */
function Unpriced() {
  const t = useT();
  return <span className="whitespace-nowrap text-ink-4" title={t("服务商没有返回费用，按 token 数和你的模型单价自己估算", "Provider did not report cost; estimate from token count and your model pricing")}>{t("未定价", "Unpriced")}</span>;
}
const secs = (ms: number | null) => (ms == null ? "—" : ms >= 10_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`);

export default function ModelsAdmin({ loaderData: m }: Route.ComponentProps) {
  const t = useT();
  const { CAPABILITY_LABEL } = adminLabels(t);
  const { run, pending } = useAdminAction();
  const [target, setTarget] = useState<AdminModels["capabilities"][number] | null>(null);
  const [choice, setChoice] = useState<string>("");
  const labelOf = (subjectOrKey: string) => {
    const key = subjectOrKey.startsWith("capability:") ? subjectOrKey.slice("capability:".length) : subjectOrKey;
    return CAPABILITY_LABEL[key] ?? m.capabilities.find((c) => c.key === key)?.label ?? subjectOrKey;
  };

  return (
    <AdminPage
      title={t("模型与评测", "Models & Eval")}
      subtitle={t("每项能力当前用哪个模型、来自哪里（后台切换 > 环境变量 > 代码默认），以及近期的成功率、耗时与费用。切换只影响之后的新任务，已有结果不重算；换精选模型前先看 SelectBench 同批对比。", "Active model per capability, its source (admin override > env var > code default), and recent success rate, latency, and cost. Switching affects only new jobs; check SelectBench before changing the selection model.")}
      actions={<FilterChips param="days" options={[{ value: "1", label: t("24 小时", "24h") }, { value: "", label: t("7 天", "7d") }, { value: "30", label: t("30 天", "30d") }]} />}
    >
      <div className="grid grid-cols-1 gap-5">
        {m.capabilities.map((c) => {
          const total = c.usage.reduce((a, u) => a + u.calls, 0);
          return (
            <Card
              key={c.key}
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {labelOf(c.key)}
                  <span className="font-mono text-ui-caption font-normal text-ink-3 [overflow-wrap:anywhere]">{c.current.model}</span>
                  <Badge tone={c.current.source === "admin" ? "accent" : "muted"}>{t(SOURCE_LABEL[c.current.source])}</Badge>
                  {c.current.invalid && <Badge tone="bad">{t("配置的 {model} 不存在，未生效", "Configured {model} not found; inactive", { model: c.current.invalid })}</Badge>}
                  {c.fallback && <span className="text-xs font-normal text-ink-3">
                    {t("备用 {model}", "Fallback {model}", { model: c.fallback.model })} · {c.fallback.primaryPaused
                      ? c.fallback.backupPaused ? t("主备均暂停，等待恢复", "Primary & fallback paused") : t("正在接续", "Failover active")
                      : c.fallback.backupPaused ? t("暂不可用", "Temporarily unavailable") : t("就绪", "Ready")}
                    {c.fallback.nextProbeAt && ` · ${t("{time} 后随新请求复查主模型", "Probes primary after {time}", { time: bj(c.fallback.nextProbeAt) })}`}
                  </span>}
                </span>
              }
              right={
                <Button
                  size="sm"
                  onClick={() => {
                    setTarget(c);
                    setChoice(c.current.model);
                  }}
                >
                  {t("切换", "Switch")}
                </Button>
              }
              pad={false}
            >
              {c.usage.length ? (
                <DataTable
                  dense
                  rows={c.usage}
                  rowKey={(u) => `${u.purpose}|${u.service}|${u.model}|${u.promptVersion}`}
                  columns={[
                    { key: "m", label: t("模型", "Model"), render: (u) => <span className="whitespace-nowrap font-mono text-ui-caption">{u.model}</span> },
                    { key: "v", label: t("提示版本", "Prompt version"), render: (u) => <span className="whitespace-nowrap font-mono text-ui-caption-md text-ink-3">{u.promptVersion ?? "—"}</span> },
                    { key: "p", label: t("用途", "Purpose"), render: (u) => <span className="whitespace-nowrap font-mono text-ui-caption-md text-ink-3">{u.purpose}</span> },
                    { key: "c", label: t("调用", "Calls"), align: "right", render: (u) => num(u.calls) },
                    {
                      key: "ok",
                      label: t("成功率", "Success rate"),
                      align: "right",
                      render: (u) => {
                        const rate = u.calls ? u.ok / u.calls : 0;
                        return <span className={rate < 0.95 ? "text-hot" : ""} title={t("失败 {failed} · 结果未知 {unknown}", "Failed {failed} · Unknown {unknown}", { failed: u.failed, unknown: u.unknown })}>{`${Math.round(rate * 1000) / 10}%`}</span>;
                      },
                    },
                    { key: "l", label: t("耗时 p50 / p95", "Latency p50 / p95"), align: "right", render: (u) => <span className="whitespace-nowrap">{`${secs(u.p50)} / ${secs(u.p95)}`}</span> },
                    { key: "t", label: t("输入 / 输出 token", "In / Out tokens"), align: "right", render: (u) => <span className="whitespace-nowrap">{`${num(u.tokensIn)} / ${num(u.tokensOut)}`}</span> },
                    {
                      key: "$",
                      label: t("费用", "Cost"),
                      align: "right",
                      render: (u) =>
                        u.actualCost !== null ? (
                          `${money(u.actualCost)}${u.currency && u.currency !== "CNY" ? ` ${u.currency}` : ""}`
                        ) : u.estimate ? (
                          <span title={t("按用量 × 单价推算", "Estimated from usage × unit price")}>≈ {money(u.estimate.amount)}{u.estimate.currency !== "CNY" ? ` ${u.estimate.currency}` : ""}</span>
                        ) : (
                          <Unpriced />
                        ),
                    },
                  ]}
                />
              ) : (
                <Empty>{t("{days} 天内没有调用", "No calls in the last {days} days", { days: m.days })}{total === 0 && c.vision ? t("（只在有图片时使用）", " (used only when images are present)") : ""}</Empty>
              )}
            </Card>
          );
        })}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title={t("切换记录", "Switch history")} pad={false}>
          {m.history.length ? (
            <DataTable
              minWidth={false}
              dense
              rows={m.history}
              rowKey={(h) => String(h.id)}
              columns={[
                { key: "at", label: t("时间", "Time"), render: (h) => <span className="num whitespace-nowrap">{bj(h.at)}</span> },
                { key: "c", label: t("能力", "Capability"), render: (h) => labelOf(h.subject) },
                { key: "m", label: t("变化", "Change"), render: (h) => <span className="font-mono text-ui-caption">{h.before?.model ?? "—"} → {h.after?.model ?? "—"}</span> },
                { key: "r", label: t("原因", "Reason"), render: (h) => <span className="text-ink-3">{h.reason}</span> },
                { key: "a", label: t("操作人", "Actor"), render: (h) => h.actor },
              ]}
            />
          ) : (
            <Empty>{t("还没有在后台切换过模型", "No model switches yet")}</Empty>
          )}
        </Card>
        <Card title={t("同批样本对比（SelectBench）", "SelectBench comparison")} right={<Link to="/admin/selectbench" className="text-accent">{t("全部运行", "All runs")}</Link>} pad={false}>
          {m.benches.length ? (
            <DataTable
              minWidth={false}
              dense
              rows={m.benches}
              rowKey={(b) => b.id}
              columns={[
                { key: "l", label: t("运行", "Run"), render: (b) => <Link to={`/admin/selectbench/${b.id}`} className="text-ink hover:text-accent">{b.label}</Link> },
                { key: "m", label: t("模型", "Model"), render: (b) => <span className="font-mono text-ui-caption-md text-ink-3">{b.models.join(", ")}</span> },
                { key: "n", label: t("样本", "Sample"), align: "right", render: (b) => num(b.sample_size) },
                { key: "at", label: t("时间", "Time"), render: (b) => <span className="num whitespace-nowrap">{bj(b.created_at)}</span> },
              ]}
            />
          ) : (
            <Empty>{t("还没有导入对比运行", "No benchmark runs imported yet")}</Empty>
          )}
        </Card>
      </div>

      <ReasonDialog
        open={!!target}
        title={t("切换模型：{label}", "Switch model: {label}", { label: target ? labelOf(target.key) : "" })}
        description={t("只影响之后的新任务。选“恢复默认”会回到环境变量或代码默认。", "Affects only new jobs. \"Restore default\" reverts to the env var or code default.")}
        confirmLabel={t("切换", "Switch")}
        busy={pending === "switch"}
        onClose={() => setTarget(null)}
        onSubmit={async (reason) =>
          (await run("POST", `/api/admin/models/${target!.key}`, { model: choice === "__default" ? null : choice, reason }, { label: "switch", success: t("已切换，下一次调用生效", "Switched; takes effect on next call") })) !== null
        }
      >
        <Field label={t("模型", "Model")}>
          <Select value={choice} onChange={(e) => setChoice(e.target.value)}>
            {m.choices
              .filter((x) => !target?.vision || x.vision)
              .map((x) => (
                <option key={x.key} value={x.key}>
                  {x.key} ({x.service})
                </option>
              ))}
            <option value="__default">{t("恢复默认（{env} 或 {def}）", "Restore default ({env} or {def})", { env: target?.env ?? "—", def: target?.defaultModel ?? "—" })}</option>
          </Select>
        </Field>
      </ReasonDialog>
    </AdminPage>
  );
}
