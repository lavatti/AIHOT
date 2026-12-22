import { SITE } from "@aihot/site";
import type { Route } from "./+types/index";
import type { AdminSystemOverview } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { checkUpstreamUpdate } from "../../lib/update-check.server";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, ButtonLink, Card, DataTable, Stat } from "../../features/admin/ui";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  const [overview, upstreamUpdate] = await Promise.all([
    adminGet<AdminSystemOverview>(request, "/api/admin/overview"),
    checkUpstreamUpdate().catch(() => null),
  ]);
  return { ...overview, upstreamUpdate };
}

export const meta: Route.MetaFunction = () => [{ title: `Overview · ${SITE.name} Admin` }];

export default function AdminOverviewPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const d = loaderData;
  return (
    <AdminPage
      title={t("系统概览", "System Overview")}
      subtitle={t("平台运行状态、审批队列、服务令牌与近期审计。", "Platform health, approvals queue, service tokens, and recent audit activity.")}
      actions={
        <div className="flex flex-wrap gap-2">
          <ButtonLink to="/admin/approvals" tone={d.approvals.pending > 0 ? "primary" : "secondary"}>
            {t("审批队列", "Approvals Queue")} ({d.approvals.pending})
          </ButtonLink>
          <ButtonLink to="/admin/iam/tokens">{t("服务令牌", "Service Tokens")}</ButtonLink>
          <a
            href="https://labourlens.pages.dev/operators/admin-msp"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-control border border-line bg-surface px-3 py-1.5 text-ui-caption font-medium text-ink-2 hover:text-ink"
          >
            {t("运维文档", "Operator Docs")}
          </a>
        </div>
      }
    >
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t("数据库与 MCP", "DB & Admin MCP")}
          value={d.health.dbOk ? "OK" : "ERR"}
          tone={d.health.dbOk ? "ok" : "bad"}
          hint={
            <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="upstream-status">
              <span>{`${d.health.commit.slice(0, 7)} · MCP ${d.health.adminMcpEnabled ? "ON" : "OFF"}`}</span>
              {d.upstreamUpdate && (
                d.upstreamUpdate.status === "latest" ? (
                  <span>· {t("上游内核", "Upstream")}: {t("最新", "latest")} ({d.upstreamUpdate.sha})</span>
                ) : (
                  <a href={d.upstreamUpdate.url} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2 hover:opacity-80">
                    · {t("上游有更新", "Upstream update")} ({d.upstreamUpdate.sha})
                  </a>
                )
              )}
            </span>
          }
        />
        <Stat
          label={t("信源状态", "Sources")}
          value={`${d.sources.enabled}/${d.sources.total}`}
          tone={d.sources.failing > 0 ? "bad" : d.sources.degraded > 0 ? "warn" : "ok"}
          hint={`${d.sources.failing} ${t("失败", "failing")} · ${d.sources.degraded} ${t("异常", "degraded")}`}
        />
        <Stat
          label={t("待处理运行", "Runs & Recovery")}
          value={d.runs.stuckReceipts + d.runs.unknownDeliveries + d.runs.failedArticles}
          tone={d.runs.stuckReceipts + d.runs.unknownDeliveries > 0 ? "warn" : "ok"}
          hint={`${d.runs.stuckReceipts} ${t("凭据", "receipts")} · ${d.runs.unknownDeliveries} ${t("投递", "deliveries")}`}
        />
        <Stat
          label={t("审批与令牌", "Approvals & Tokens")}
          value={`${d.approvals.pending} / ${d.tokens.active}`}
          tone={d.approvals.pending > 0 ? "warn" : "ok"}
          hint={t("待审批 L2 / 活跃令牌", "Pending L2 / Active tokens")}
        />
      </div>

      <Card title={t("近期审计记录", "Recent Audit Log")} right={<ButtonLink to="/admin/audit" size="sm">{t("查看全部", "View all")}</ButtonLink>} pad={false}>
        <DataTable
          rows={d.recentAudit}
          rowKey={(r) => r.id}
          empty={t("暂无审计记录", "No audit records yet")}
          columns={[
            { key: "t", label: t("时间", "Time"), render: (r) => <span className="num whitespace-nowrap">{bj(r.created_at, true)}</span> },
            { key: "who", label: t("操作人", "Actor"), render: (r) => <span className="font-mono text-ui-caption">{r.actor}</span> },
            { key: "type", label: t("主体", "Type"), render: (r) => <Badge tone={r.actor_type === "agent" ? "accent" : "muted"}>{r.actor_type ?? "human"}</Badge> },
            { key: "a", label: t("操作", "Action"), render: (r) => <span className="font-mono text-ui-caption-lg text-ink">{r.action}</span> },
            { key: "res", label: t("结果", "Result"), render: (r) => <Badge tone={r.result === "rejected" || r.result === "failed" ? "bad" : "ok"}>{r.result ?? "success"}</Badge> },
          ]}
        />
      </Card>
    </AdminPage>
  );
}
