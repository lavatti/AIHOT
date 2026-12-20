import { SITE } from "@aihot/site";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/approvals";
import type { AdminApproval } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, FilterChips, Json } from "../../features/admin/ui";
import { useT } from "../../lib/i18n";

function ApprovalEvidenceCell({ r, t }: { r: AdminApproval; t: (zh: string, en: string) => string }) {
  const imp = r.impact_summary ?? {};
  const ev = imp.evidence;
  const urls = imp.resourceUrls ?? [];
  const warnings = imp.warnings ?? [];
  const safeExternal = (u: string) => /^https?:\/\//i.test(u);

  return (
    <div className="max-w-xl space-y-2 text-ui-caption">
      {urls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {urls.map((u, i) => u.external && safeExternal(u.url) ? (
            <a
              key={i}
              href={u.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded bg-bg-sunk px-2 py-0.5 font-mono text-accent underline hover:bg-accent-soft/40"
            >
              {u.label}: {u.url} ↗
            </a>
          ) : (
            <Link
              key={i}
              to={u.url}
              className="inline-flex items-center gap-1 rounded bg-bg-sunk px-2 py-0.5 font-mono text-ink-2 underline hover:text-ink"
            >
              {u.label}
            </Link>
          ))}
        </div>
      )}

      {ev && (
        <div className="flex flex-wrap gap-1.5">
          {ev.weights && (
            <Badge tone="muted">
              {t("权重", "Weight")}: {ev.weights.tier ?? "T2"} ({ev.weights.threshold ?? "?"})
              {ev.weights.participationMode ? ` · ${ev.weights.participationMode}` : ""}
            </Badge>
          )}
          {ev.relevance && (
            <Badge tone={ev.relevance.matchedItems > 0 ? "ok" : "warn"}>
              {t("相关度", "Relevance")}: {ev.relevance.scorePercent}% ({ev.relevance.matchedItems}/{ev.relevance.totalPreview})
              {ev.relevance.matchedTopics.length ? ` [${ev.relevance.matchedTopics.slice(0, 3).join(", ")}]` : ""}
            </Badge>
          )}
          {ev.safetyChecks?.map((sc, idx) => (
            <Badge key={idx} tone={sc.ok ? "ok" : "bad"} title={sc.detail}>
              {sc.label}: {sc.ok ? "OK" : "FAIL"}
            </Badge>
          ))}
          {ev.previewCount !== undefined && (
            <Badge tone={ev.previewCount > 0 ? "ok" : "warn"}>
              Preview: {ev.previewCount}
            </Badge>
          )}
        </div>
      )}

      {ev?.previewError && (
        <p className="text-danger">{t("预览失败", "Preview error")}: {ev.previewError}</p>
      )}

      {ev?.sample && ev.sample.length > 0 && (
        <ul className="space-y-0.5 rounded bg-bg-sunk/60 p-2">
          {ev.sample.slice(0, 3).map((item, idx) => (
            <li key={idx} className="truncate">
              {safeExternal(item.url) ? (
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-ink underline hover:text-accent">
                  {item.title || item.url} ↗
                </a>
              ) : (
                <span>{item.title || item.url}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {warnings.length > 0 && (
        <ul className="space-y-0.5 text-warn">
          {warnings.map((w, i) => <li key={i}>• {w}</li>)}
        </ul>
      )}

      <Json value={{ diff: r.diff, impact: r.impact_summary }} label="Diff & Raw Evidence" />
    </div>
  );
}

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
            { key: "diff", label: t("证据与变更", "Evidence & Diff"), render: (r) => <ApprovalEvidenceCell r={r} t={t} /> },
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
