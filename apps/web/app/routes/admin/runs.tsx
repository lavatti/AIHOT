import { useState } from "react";
import { SITE } from "@aihot/site";
import { useT } from "../../lib/i18n";
import { useFetcher } from "react-router";
import { useEffect } from "react";
import type { Route } from "./+types/runs";
import type { AdminDeliveryIssue, AdminReceiptIssue, AdminRuns } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { ago, bj, duration, num, resolveSubjectUrl } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Dot, Empty, Field, Json, ReasonDialog, Select, Stat, Time } from "../../features/admin/ui";
import { Link } from "../../lib/link";


import { L } from "../../lib/i18n";
import type { Phrase } from "@aihot/contracts/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminRuns>(request, "/api/admin/runs");
}

export const meta: Route.MetaFunction = () => [{ title: `Runs · ${SITE.name} Admin` }];

const STATE_LABEL: Record<string, Phrase> = {
  created: L("排队", "Queued"),
  retry: L("等待重试", "Retrying"),
  active: L("执行中", "Active"),
};

export default function RunsAdmin({ loaderData }: Route.ComponentProps) {
  const refresh = useFetcher<typeof loader>();
  const r = refresh.data ?? loaderData;
  const { run, pending } = useAdminAction();
  const t = useT();
  const [receipt, setReceipt] = useState<AdminReceiptIssue | null>(null);
  const [billed, setBilled] = useState("false");
  const [delivery, setDelivery] = useState<AdminDeliveryIssue | null>(null);
  const [outcome, setOutcome] = useState<"sent" | "drop" | "resend">("sent");
  // Failure group to put back into processing ("" = every failure of the last 30 days).
  const [requeue, setRequeue] = useState<string | null>(null);

  // Live view: refresh every 20 s while visible.
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && refresh.state === "idle" && refresh.load("/admin/runs"), 20_000);
    return () => clearInterval(t);
  }, [refresh]);

  const backlog = new Map<string, Record<string, { n: number; oldest: string }>>();
  for (const q of r.queues) backlog.set(q.name, { ...(backlog.get(q.name) ?? {}), [q.state]: { n: q.n, oldest: q.oldest } });
  const queued = r.queues.filter((q) => q.state !== "active").reduce((a, q) => a + q.n, 0);
  const worker = r.processes.find((p) => p.role === "worker");
  const failing = r.jobs.filter((j) => j.status === "failed");

  return (
    <AdminPage title={t("运行", "Runs")} subtitle={<>{t("任务、队列、信源延迟与需要人工核对的回执和投递。每 20 秒自动刷新 · 最近检查", "Jobs, queues, source delays, and receipts/deliveries needing review. Auto-refreshes every 20s · Last checked")} {bj(r.checkedAt)}</>}>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          label="worker"
          value={<span className="inline-flex items-center gap-2 text-ui-heading-sm"><Dot tone={worker?.alive ? "ok" : "bad"} />{worker ? (worker.alive ? t("运行中", "Running") : t("心跳中断", "Heartbeat lost")) : t("无心跳", "No heartbeat")}</span>}
          hint={worker ? `${worker.host} · ${t("心跳", "Heartbeat")} ${ago(worker.at)}` : t("worker 未上报心跳", "Worker has not reported")}
        />
        <Stat label={t("队列积压", "Queue backlog")} value={num(queued)} tone={queued > 500 ? "warn" : undefined} hint={t("排队与等待重试", "Queued and retrying")} />
        <Stat label={t("失败的定时任务", "Failed jobs")} value={num(failing.length)} tone={failing.length ? "bad" : "ok"} hint={t("最近一次运行失败", "Failed on last run")} />
        <Stat label={t("回执结果未知", "Unknown receipts")} value={num(r.receipts.issues.filter((x) => x.status === "unknown").length)} tone={r.receipts.issues.some((x) => x.status === "unknown") ? "bad" : "ok"} hint={t(`7 天 ${num(Object.values(r.receipts.counts).reduce((a, b) => a + b, 0))} 次付费请求`, `${num(Object.values(r.receipts.counts).reduce((a, b) => a + b, 0))} paid requests in 7d`)} />
        <Stat label={t("投递待核实", "Pending deliveries")} value={num(r.deliveries.filter((d) => d.status === "unknown").length)} tone={r.deliveries.some((d) => d.status === "unknown") ? "bad" : "ok"} />
      </div>

      {r.grouping.waiting > 0 && (
        <Card className="mb-5" title={t("等待去重确认的精选", "Picks awaiting deduplication")} right={<span>{t("{n} 条等待", "{n} waiting", { n: num(r.grouping.waiting) })} · {t("{n} 条超过 10 分钟", "{n} over 10m", { n: num(r.grouping.needsAttention) })}</span>} pad={false}>
          <p className="px-4 py-3 text-ui-label text-ink-3">{t("这些新闻已达到精选条件，确认是否重复后才会进入精选。最多展示等待最久的 30 条。", "These items meet pick criteria and are awaiting deduplication before entering Top Picks. Up to 30 oldest shown.")}</p>
          <DataTable minWidth={false} dense rows={r.grouping.items} rowKey={(item) => item.articleId} columns={[
            { key: "title", label: t("新闻", "News"), render: (item) => <Link className="text-accent" to={`/admin/content/${item.articleId}`}>{item.title}</Link> },
            { key: "since", label: t("开始等待", "Waiting since"), render: (item) => <Time at={item.since} /> },
            { key: "recovery", label: t("下一步", "Next step"), render: (item) => <Badge tone={item.recovery === "manual" ? "bad" : "warn"}>{item.recovery === "manual" ? t("需处理后恢复", "Needs manual action") : item.recovery === "receipt" ? t("等待付费结果自动恢复", "Waiting for paid receipt") : t("自动处理中", "Processing")}</Badge> },
            { key: "error", label: t("原因", "Reason"), render: (item) => <span className="line-clamp-2 text-ui-caption text-ink-3">{item.receiptId ? `${t("回执 #{id}", "Receipt #{id}", { id: item.receiptId })} · ` : ""}{item.error ?? t("等待身份确认", "Awaiting identity check")}</span> },
          ]} />
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={t("队列", "Queues")} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={[...backlog.entries()]}
            rowKey={([name]) => name}
            empty={t("队列是空的", "Queue is empty")}
            columns={[
              { key: "n", label: t("队列", "Queue"), render: ([name]) => <span className="font-mono text-ui-caption-lg">{name}</span> },
              ...(["created", "retry", "active"] as const).map((st) => ({
                key: st,
                label: t(STATE_LABEL[st]),
                align: "right" as const,
                render: ([, v]: [string, Record<string, { n: number; oldest: string }>]) => (v[st] ? <span title={t("最早 {time}", "Oldest {time}", { time: bj(v[st]!.oldest, true) })}>{num(v[st]!.n)}</span> : <span className="text-ink-4">0</span>),
              })),
              { key: "old", label: t("最早排队", "Oldest queued"), render: ([, v]) => <Time at={v.created?.oldest ?? v.retry?.oldest ?? null} /> },
            ]}
          />
        </Card>
        <Card title={t("定时任务", "Scheduled jobs")} pad={false} scrollable>
          <DataTable
            minWidth={false}
            dense
            rows={r.jobs}
            rowKey={(j) => j.job}
            columns={[
              { key: "j", label: t("任务", "Job"), render: (j) => <span className="font-mono text-ui-caption-lg">{j.job}</span> },
              { key: "s", label: t("上次", "Last"), render: (j) => <Badge tone={j.status === "ok" ? "ok" : j.status === "failed" ? "bad" : "muted"} title={j.error ?? undefined}>{j.status ?? t("运行中", "Running")}</Badge> },
              { key: "at", label: t("时间", "Time"), render: (j) => <Time at={j.started_at} /> },
              { key: "d", label: t("耗时", "Duration"), align: "right", render: (j) => duration(j.started_at, j.finished_at) },
              { key: "f", label: t("24h 失败", "24h Failed"), align: "right", render: (j) => (j.failed_24h ? <span className="text-hot">{j.failed_24h}/{j.runs_24h}</span> : `0/${j.runs_24h}`) },
            ]}
          />
        </Card>
      </div>

      {r.failedJobs.length > 0 && (
        <Card className="mt-5" title={t("24 小时内失败的队列任务", "Failed queue jobs (24h)")} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={r.failedJobs}
            rowKey={(j) => j.name}
            columns={[
              { key: "n", label: t("队列", "Queue"), render: (j) => <span className="font-mono text-ui-caption-lg">{j.name}</span> },
              { key: "c", label: t("失败", "Failed"), align: "right", render: (j) => num(j.failed) },
              { key: "l", label: t("最近", "Latest"), render: (j) => <Time at={j.last} /> },
              { key: "o", label: t("最近错误", "Last error"), render: (j) => <span className="line-clamp-2 font-mono text-ui-caption-md text-ink-3">{j.last_output}</span> },
            ]}
          />
        </Card>
      )}

      <div className="mt-5 grid gap-5 grid-cols-1">
        <Card title={t("需要核对的付费回执", "Paid receipts needing review")} right={<span>{Object.entries(r.receipts.counts).map(([k, v]) => `${k} ${v}`).join(" · ")}</span>} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={r.receipts.issues}
            rowKey={(x) => x.id}
            empty={t("没有待处理的回执", "No pending receipts")}
            columns={[
              { key: "id", label: t("回执", "Receipt"), render: (x) => <span className="num">#{x.id}</span> },
              { key: "s", label: t("状态", "Status"), render: (x) => <Badge tone={x.status === "unknown" ? "bad" : "warn"}>{x.status}</Badge> },
              { key: "w", label: t("服务", "Service"), render: (x) => <span className="break-words">{x.service}{x.model ? ` · ${x.model}` : ""}</span> },
              {
                key: "p",
                label: t("用途", "Purpose"),
                render: (x) => {
                  const href = resolveSubjectUrl(x.subject) ?? (x.subject && /^[\w-]{10,}$/.test(x.subject) && x.purpose.includes("analy") ? `/admin/content/${x.subject}` : null);
                  return href ? <Link className="text-accent hover:underline" to={href}>{x.purpose}</Link> : x.purpose;
                },
              },
              { key: "e", label: t("错误", "Error"), render: (x) => <span className="line-clamp-2 break-words text-ui-caption text-ink-3" title={x.error ?? ""}>{x.error}</span> },
              { key: "a", label: "", render: (x) => (x.status === "unknown" ? <Button size="sm" onClick={() => setReceipt(x)}>{t("核对", "Review")}</Button> : null) },
            ]}
          />
        </Card>
        <Card title={t("需要核实的投递", "Deliveries needing review")} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={r.deliveries}
            rowKey={(d) => d.id}
            empty={t("没有待核实的投递", "No pending deliveries")}
            columns={[
              { key: "t", label: t("目标", "Target"), render: (d) => <Link className="text-accent hover:underline" to="/admin/settings">{d.target_key}</Link> },
              { key: "s", label: t("状态", "Status"), render: (d) => <Badge tone={d.status === "unknown" ? "bad" : "warn"}>{d.status}</Badge> },
              { key: "sub", label: t("内容", "Subject"), render: (d) => (d.subject_kind === "selected" ? <Link className="text-accent" to={`/admin/content/${d.subject_id}`}>{d.subject_id}</Link> : `${d.subject_kind} ${d.subject_id}`) },
              { key: "at", label: t("时间", "Time"), render: (d) => <Time at={d.updated_at} /> },
              { key: "a", label: "", render: (d) => <Button size="sm" onClick={() => setDelivery(d)}>{t("处理", "Resolve")}</Button> },
            ]}
          />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 grid-cols-1">
        <Card title={t("延迟或失败的信源", "Lagging or failing sources")} right={<Link className="text-accent" to="/admin/sources?health=failing">{t("全部失败信源", "All failing sources")}</Link>} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={r.lagging}
            rowKey={(s) => s.id}
            empty={t("信源都按时采集", "All sources on schedule")}
            columns={[
              { key: "n", label: t("信源", "Source"), render: (s) => <Link className="text-ink hover:text-accent" to={`/admin/sources/${encodeURIComponent(s.id)}`}>{s.name}</Link> },
              { key: "h", label: t("健康", "Health"), render: (s) => <Badge tone={s.health === "failing" ? "bad" : s.health === "degraded" ? "warn" : "muted"}>{s.health}</Badge> },
              { key: "ok", label: t("上次成功", "Last OK"), render: (s) => <Time at={s.last_ok_at} /> },
              { key: "nx", label: t("应抓", "Next due"), render: (s) => <Time at={s.next_fetch_at} /> },
              { key: "e", label: t("错误", "Error"), render: (s) => <span className="line-clamp-1 break-words text-ui-caption text-ink-3" title={s.last_error ?? ""}>{s.last_error}</span> },
            ]}
          />
        </Card>
        <Card
          title={t("处理失败（30 天，按错误归类）", "Processing failures (30d, by error)")}
          right={
            <span className="flex flex-wrap items-center gap-3">
              {r.retrying.count > 0 && <span>{t("等待重试 {n} 条", "Retrying {n}", { n: num(r.retrying.count) })} · {t("下一次", "Next")} <Time at={r.retrying.next} /></span>}
              {r.errors.length > 0 && <Button size="sm" onClick={() => setRequeue("")}>{t("全部重新处理", "Requeue all")}</Button>}
            </span>
          }
          pad={false}
        >
          <DataTable
            minWidth={false}
            dense
            rows={r.errors}
            rowKey={(e) => e.error}
            empty={t("没有处理失败", "No processing failures")}
            columns={[
              { key: "e", label: t("错误", "Error"), render: (e) => <span className="break-words font-mono text-ui-caption-md text-ink-2">{e.error}</span> },
              { key: "n", label: t("条数", "Count"), align: "right", render: (e) => num(e.n) },
              { key: "x", label: t("示例", "Example"), render: (e) => <Link className="text-accent" to={`/admin/content/${e.example}`}>{t("查看", "View")}</Link> },
              { key: "l", label: t("最近", "Latest"), render: (e) => <Time at={e.last} /> },
              { key: "a", label: "", align: "right", render: (e) => <Button size="sm" onClick={() => setRequeue(e.error)}>{t("重新处理", "Requeue")}</Button> },
            ]}
          />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title={t("任务时间线", "Job timeline")} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={r.timeline}
            rowKey={(jobRow) => jobRow.id}
            columns={[
              { key: "at", label: t("开始", "Started"), render: (jobRow) => <span className="num">{bj(jobRow.started_at)}</span> },
              { key: "j", label: t("任务", "Job"), render: (jobRow) => <span className="break-words font-mono text-ui-caption">{jobRow.job}</span> },
              { key: "s", label: t("结果", "Result"), render: (jobRow) => <Badge tone={jobRow.status === "ok" ? "ok" : jobRow.status === "failed" ? "bad" : "muted"} title={jobRow.error ?? undefined}>{jobRow.status ?? t("运行中", "Running")}</Badge> },
              { key: "d", label: t("耗时", "Duration"), align: "right", render: (jobRow) => duration(jobRow.started_at, jobRow.finished_at) },
            ]}
          />
        </Card>
        <Card title={t("外部上报", "External ingest")} pad={false}>
          {r.ingest.length ? (
            <DataTable
              minWidth={false}
              dense
              rows={r.ingest}
              rowKey={(e) => `${e.client}-${e.created_at}`}
              columns={[
                { key: "at", label: t("时间", "Time"), render: (e) => <Time at={e.created_at} /> },
                { key: "c", label: t("客户端", "Client"), render: (e) => e.client },
                { key: "k", label: t("类型", "Type"), render: (e) => e.kind },
                { key: "s", label: t("结果", "Result"), render: (e) => <Badge tone={e.status === "ok" ? "ok" : e.status === "error" ? "bad" : "muted"} title={e.error ?? undefined}>{e.status}</Badge> },
                { key: "x", label: t("摘要", "Summary"), render: (e) => <Json value={e.summary} label={t("摘要", "Summary")} /> },
              ]}
            />
          ) : (
            <Empty>{t("还没有外部上报（采集脚本）", "No external ingest reports yet")}</Empty>
          )}
        </Card>
      </div>

      {r.processes.length > 0 && (
        <Card className="mt-5" title={t("进程", "Processes")}>
          <ul className="grid gap-2 text-ui-label sm:grid-cols-2 lg:grid-cols-3">
            {r.processes.map((p) => (
              <li key={p.role} className="flex items-center gap-2">
                <Dot tone={p.alive ? "ok" : "bad"} />
                <span className="font-medium">{p.role}</span>
                <span className="text-ink-3">{p.host} · pid {p.pid} · {p.release} · {t("启动于 {time}", "Started {time}", { time: bj(p.startedAt) })}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ReasonDialog
        open={!!receipt}
        title={t("核对回执 #{id}", "Review receipt #{id}", { id: receipt?.id ?? "" })}
        description={t("自动恢复后仍未知的请求需要人工放行。核对计费情况；暂时无法核对但已获准恢复时，选择计费未知并写明授权。放行后会再次调用，可能重复计费。", "Requests still unknown after auto-recovery require manual release. Check billing first; if approved before verifying, select Unknown billing and note authorization. Releasing will re-run the call.")}
        confirmLabel={t("记录并放行", "Record & release")}
        busy={pending === "release"}
        onClose={() => setReceipt(null)}
        onSubmit={async (note) => (await run("POST", `/api/admin/receipts/${receipt!.id}/release`, { billed: billed === "unknown" ? null : billed === "true", note }, { label: "release", success: t("已放行", "Released") })) !== null}
      >
        <Field label={t("供应商是否计费", "Was provider billed?")}>
          <Select value={billed} onChange={(e) => setBilled(e.target.value)}>
            <option value="false">{t("未计费（请求没有被接受）", "Not billed (request rejected)")}</option>
            <option value="true">{t("已计费（结果没有取回）", "Billed (response not retrieved)")}</option>
            <option value="unknown">{t("计费未知（已获准恢复）", "Billing unknown (approved to recover)")}</option>
          </Select>
        </Field>
      </ReasonDialog>
      <ReasonDialog
        open={requeue !== null}
        title={requeue ? t("重新处理这一类失败", "Requeue this failure group") : t("重新处理全部失败", "Requeue all failures")}
        description={t("这些文章会重新进入处理队列（正文、判断、发布）。模型调用会重新计费；供应商拒绝的内容可能再次失败。", "These items will re-enter the processing queue (body, selection, publish). Model calls will be billed again; provider-rejected items may fail again.")}
        confirmLabel={t("重新处理", "Requeue")}
        busy={pending === "requeue"}
        onClose={() => setRequeue(null)}
        onSubmit={async (reason) => (await run("POST", "/api/admin/processing/requeue", { group: requeue || null, reason }, { label: "requeue", success: t("已重新排队", "Requeued") })) !== null}
      />
      <ReasonDialog
        open={!!delivery}
        title={t("处理投递", "Resolve delivery")}
        description={t("先到对应飞书群确认有没有收到。确认没收到再重发；开发环境不会真的发出。", "Check the target Feishu group first. Resend only if confirmed missing; dev environments do not actually send.")}
        confirmLabel={t("确认", "Confirm")}
        danger={outcome === "resend"}
        busy={pending === "delivery"}
        onClose={() => setDelivery(null)}
        onSubmit={async (note) => (await run("POST", `/api/admin/deliveries/${delivery!.id}/resolve`, { outcome, note }, { label: "delivery", success: t("已处理", "Resolved") })) !== null}
      >
        <Field label={t("结果", "Outcome")}>
          <Select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
            <option value="sent">{t("群里已收到，标记为已送达", "Received in group; mark delivered")}</option>
            <option value="drop">{t("不再发送", "Do not send")}</option>
            <option value="resend">{t("群里没有，重新发送", "Missing in group; resend")}</option>
          </Select>
        </Field>
      </ReasonDialog>
    </AdminPage>
  );
}
