import { SITE } from "@aihot/site";
import { useSearchParams } from "react-router";
import type { Route } from "./+types/approvals";
import type { AdminApproval } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, FilterChips, Json } from "../../features/admin/ui";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  const status = new URL(request.url).searchParams.get("status");
  return adminGet<{ rows: AdminApproval[] }>(request, `/api/admin/approvals${status ? `?status=${encodeURIComponent(status)}` : ""}`);
}

export const meta: Route.MetaFunction = () => [{ title: `Approvals · ${SITE.name} Admin` }];

export default function ApprovalsPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const [sp] = useSearchParams();
  const { run, pending } = useAdminAction();
  const status = sp.get("status") ?? "";

  async function decide(id: string, action: "approve" | "reject") {
    await run("POST", `/api/admin/approvals/${encodeURIComponent(id)}/${action}`, {
      reason: action === "approve" ? "Approved by human operator" : "Rejected by human operator",
    }, { label: `${action}-${id}` });
  }

  return (
    <AdminPage
      title={t("审批队列", "Approvals Queue")}
      subtitle={t("审查 AI Agent 提交的 L2 变更 Diff，批准后代理方可使用 approval_id 执行。", "Review L2 dry-run diffs prepared by AI agents. Agents can only execute after human approval.")}
    >
      <div className="mb-4">
        <FilterChips
          param="status"
          options={[
            { value: "", label: t("全部", "All") },
            { value: "pending_human", label: t("待审批", "Pending") },
            { value: "approved", label: t("已批准", "Approved") },
            { value: "rejected", label: t("已拒绝", "Rejected") },
          ]}
        />
      </div>
      <Card pad={false}>
        <DataTable
          rows={status ? loaderData.rows.filter((r) => r.status === status) : loaderData.rows}
          rowKey={(r) => r.id}
          empty={t("暂无审批请求", "No approval requests")}
          columns={[
            { key: "t", label: t("时间", "Created"), render: (r) => <span className="num whitespace-nowrap">{bj(r.created_at, true)}</span> },
            { key: "req", label: t("发起方", "Requester"), render: (r) => <span className="font-mono text-ui-caption">{r.requester_actor}</span> },
            { key: "act", label: t("操作", "Action"), render: (r) => <span className="font-mono text-ui-caption-lg text-ink">{r.action}</span> },
            { key: "sub", label: t("对象", "Subject"), render: (r) => <span className="font-mono text-ui-caption">{r.subject}</span> },
            { key: "diff", label: "Diff", render: (r) => <Json value={{ diff: r.diff, impact: r.impact_summary }} label="Diff" /> },
            {
              key: "st",
              label: t("状态", "Status"),
              render: (r) => (
                <Badge tone={r.status === "approved" ? "ok" : r.status === "rejected" || r.status === "expired" ? "bad" : "warn"}>
                  {r.used_at ? `${r.status} (used)` : r.status}
                </Badge>
              ),
            },
            {
              key: "ops",
              label: t("操作", "Decision"),
              render: (r) => r.status === "pending_human" ? (
                <div className="flex gap-1.5">
                  <Button size="sm" tone="primary" disabled={pending === `approve-${r.id}`} onClick={() => decide(r.id, "approve")}>
                    {t("批准", "Approve")}
                  </Button>
                  <Button size="sm" tone="danger" disabled={pending === `reject-${r.id}`} onClick={() => decide(r.id, "reject")}>
                    {t("拒绝", "Reject")}
                  </Button>
                </div>
              ) : null,
            },
          ]}
        />
      </Card>
    </AdminPage>
  );
}
