import { useState } from "react";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/approvals";
import type { AdminApproval, ApprovalDiffEntry } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, Empty, Json, ReasonDialog, Time } from "../../features/admin/ui";
import { useT } from "../../lib/i18n";
import { Link } from "../../lib/link";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<{ rows: AdminApproval[] }>(request, "/api/admin/approvals");
}

export const meta: Route.MetaFunction = () => [{ title: `Approvals · ${SITE.name} Admin` }];

function resolveSubjectUrl(subject: string): string | null {
  const idx = subject.indexOf(":");
  if (idx <= 0) return null;
  const prefix = subject.slice(0, idx);
  const id = subject.slice(idx + 1);
  if (!id) return null;
  switch (prefix) {
    case "source": return `/admin/sources/${encodeURIComponent(id)}`;
    case "article": return `/admin/content/${encodeURIComponent(id)}`;
    case "capability": return "/admin/models";
    case "group":
    case "receipt": return "/admin/runs";
    case "feedback": return "/admin/feedback";
    case "story": return "/admin/content";
    default: return null;
  }
}

interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function computeFieldChanges(diff: ApprovalDiffEntry[]): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const entry of diff) {
    if (isPlainObject(entry.before) && isPlainObject(entry.after)) {
      const keys = entry.path === "patch"
        ? Object.keys(entry.after)
        : Array.from(new Set([...Object.keys(entry.before), ...Object.keys(entry.after)]));
      for (const k of keys) {
        const bv = entry.before[k];
        const av = entry.after[k];
        if (JSON.stringify(bv) !== JSON.stringify(av)) {
          changes.push({ field: k, before: bv, after: av });
        }
      }
    } else {
      changes.push({ field: entry.path, before: entry.before, after: entry.after });
    }
  }
  return changes;
}

function formatScalar(v: unknown): string {
  if (v === undefined) return "—";
  if (v === null) return "null";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

function ApprovalCard({
  r,
  pending,
  onApprove,
  onReject,
  t,
}: {
  r: AdminApproval;
  pending: string | null;
  onApprove: () => void;
  onReject: () => void;
  t: ReturnType<typeof useT>;
}) {
  const evidence = r.impact_summary?.evidence;
  const resourceUrls = r.impact_summary?.resourceUrls ?? [];
  const warnings = r.impact_summary?.warnings ?? [];
  const subjectHref = resolveSubjectUrl(r.subject);
  const fieldChanges = computeFieldChanges(r.diff ?? []);

  const statusTone = r.status === "approved" ? "ok" : r.status === "rejected" || r.status === "expired" ? "bad" : "warn";
  const statusLabel =
    r.status === "approved"
      ? t("已批准", "Approved")
      : r.status === "rejected"
        ? t("已拒绝", "Rejected")
        : r.status === "expired"
          ? t("已过期", "Expired")
          : t("待人工审批", "Pending Human");

  return (
    <Card>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge tone="info">
              <span className="font-mono">{r.action}</span>
            </Badge>
            {subjectHref ? (
              <Link to={subjectHref} className="break-all font-mono text-ui-label text-accent underline underline-offset-2 hover:opacity-80">
                {r.subject}
              </Link>
            ) : (
              <span className="break-all font-mono text-ui-label text-ink">{r.subject}</span>
            )}
            <span className="text-ui-caption text-ink-3">·</span>
            <span className="break-all font-mono text-ui-caption text-ink-3">{r.requester_actor}</span>
            <span className="text-ui-caption text-ink-4">·</span>
            <span className="text-ui-caption text-ink-3">
              <Time at={r.created_at} />
            </span>
          </div>
          <div className="inline-flex shrink-0 flex-wrap items-center gap-2">
            <Badge tone={statusTone}>{r.used_at ? `${statusLabel} (${t("已使用", "used")})` : statusLabel}</Badge>
            {r.status === "pending_human" && (
              <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                <Button size="sm" tone="primary" busy={pending === `approve-${r.id}`} onClick={onApprove}>
                  {t("批准", "Approve")}
                </Button>
                <Button size="sm" tone="danger" busy={pending === `reject-${r.id}`} onClick={onReject}>
                  {t("拒绝", "Reject")}
                </Button>
              </div>
            )}
          </div>
        </div>
        <div className="rounded-control bg-bg-sunk/60 px-3 py-2 text-ui-label text-ink ring-1 ring-line">
          <span className="mr-2 text-ui-caption font-semibold uppercase tracking-wide text-ink-3">{t("申请原因", "Reason")}:</span>
          {r.reason ? (
            <span>{r.reason}</span>
          ) : (
            <span className="italic text-ink-4">{t("未填写原因", "No reason provided")}</span>
          )}
        </div>

        {(resourceUrls.length > 0 || warnings.length > 0) && (
          <div className="flex flex-wrap items-center gap-3 text-ui-caption">
            {resourceUrls.map((u) =>
              u.external || u.url.startsWith("http") ? (
                <a
                  key={u.url}
                  href={u.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-accent underline underline-offset-2 hover:opacity-80"
                >
                  {u.label} ↗
                </a>
              ) : (
                <Link key={u.url} to={u.url} className="inline-flex items-center gap-1 font-medium text-accent underline underline-offset-2 hover:opacity-80">
                  {u.label} →
                </Link>
              ),
            )}
            {warnings.map((w, idx) => (
              <span key={idx} className="text-amber">⚠ {w}</span>
            ))}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2 rounded-control bg-surface-2/40 p-3 ring-1 ring-line">
            <div className="text-ui-caption-lg font-semibold text-ink-2">{t("字段变更", "Field Changes")}</div>
            {fieldChanges.length > 0 ? (
              <dl className="space-y-1.5 text-ui-caption">
                {fieldChanges.map((c, idx) => (
                  <div key={`${c.field}-${idx}`} className="flex flex-wrap items-baseline gap-1.5">
                    <dt className="font-mono font-medium text-ink">{c.field}:</dt>
                    <dd className="flex flex-wrap items-center gap-1.5">
                      <span className="break-all rounded bg-hot-soft px-1.5 py-0.5 font-mono text-hot line-through">{formatScalar(c.before)}</span>
                      <span className="text-ink-4">→</span>
                      <span className="break-all rounded bg-ok/10 px-1.5 py-0.5 font-mono text-ok">{formatScalar(c.after)}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="text-ui-caption text-ink-4">{t("无字段变更详情", "No field-level diff recorded")}</div>
            )}
            <Json value={r.diff} label={t("原始变更", "Raw diff")} />
          </div>

          <div className="space-y-2 rounded-control bg-surface-2/40 p-3 ring-1 ring-line">
            <div className="text-ui-caption-lg font-semibold text-ink-2">{t("核验依据", "Verification Evidence")}</div>
            {evidence ? (
              <div className="space-y-2 text-ui-caption">
                {evidence.weights && (
                  <div className="flex flex-wrap gap-1.5">
                    {evidence.weights.tier && <Badge tone="info">{evidence.weights.tier}</Badge>}
                    {evidence.weights.threshold !== undefined && <Badge tone="muted">T ≥ {evidence.weights.threshold}</Badge>}
                    {evidence.weights.participationMode && <Badge tone="muted">{evidence.weights.participationMode}</Badge>}
                    {evidence.weights.selectionClass && <Badge tone="muted">{evidence.weights.selectionClass}</Badge>}
                  </div>
                )}

                {evidence.safetyChecks && evidence.safetyChecks.length > 0 && (
                  <ul className="space-y-1">
                    {evidence.safetyChecks.map((sc) => (
                      <li key={sc.label} className={sc.ok ? "text-ok" : "text-hot"}>
                        {sc.ok ? "✓" : "✕"} <span className="font-medium">{sc.label}</span>: {sc.detail}
                      </li>
                    ))}
                  </ul>
                )}

                {evidence.relevance && (
                  <div className="text-ink-2">
                    {t("行业相关性", "Relevance")}: {evidence.relevance.matchedItems}/{evidence.relevance.totalPreview} ({evidence.relevance.scorePercent}%)
                    {evidence.relevance.matchedTopics.length > 0 && ` · ${evidence.relevance.matchedTopics.join(", ")}`}
                  </div>
                )}

                {evidence.previewCount !== undefined && (
                  <div className="text-ink-3">{t("预览条目数", "Preview items")}: {evidence.previewCount}</div>
                )}

                {evidence.previewError && (
                  <div className="text-hot">{t("预览失败", "Preview error")}: {evidence.previewError}</div>
                )}

                {evidence.sample && evidence.sample.length > 0 && (
                  <ul className="space-y-1">
                    {evidence.sample.slice(0, 3).map((item, idx) => (
                      <li key={idx} className="truncate">
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-ink-2 underline underline-offset-2 hover:text-accent">
                          {item.title || item.url}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="text-ui-caption text-ink-4">
                {t("历史请求未记录结构化核验依据，请结合左侧字段变更与目标链接核对。", "No structured evidence recorded for this historical request; verify via field changes and target link.")}
              </div>
            )}
          </div>
        </div>

        {(r.approved_by || r.rejected_reason) && (
          <div className="flex flex-wrap gap-4 border-t border-line pt-2 text-ui-caption text-ink-3">
            {r.approved_by && (
              <span>
                {t("审批人", "Reviewed by")}: <span className="font-mono text-ink-2">{r.approved_by}</span>
                {r.approved_at ? ` (${bj(r.approved_at, true)})` : ""}
              </span>
            )}
            {r.rejected_reason && (
              <span className="text-hot">{t("拒绝原因", "Rejection reason")}: {r.rejected_reason}</span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function ApprovalsPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { run, pending } = useAdminAction();
  const [decisionTarget, setDecisionTarget] = useState<{ approval: AdminApproval; decision: "approve" | "reject" } | null>(null);

  return (
    <AdminPage
      title={t("审批队列", "Approvals Queue")}
      subtitle={t("AI Agent 发起的 L2 变更需经人工审查核验依据后方可执行；approval_id 单次有效且绑定参数哈希。", "L2 changes proposed by AI agents require human review of evidence before execution; approval_id is single-use and parameter-bound.")}
    >
      {loaderData.rows.length === 0 ? (
        <Card>
          <Empty>{t("暂无审批请求", "No approval requests")}</Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          {loaderData.rows.map((r) => (
            <ApprovalCard
              key={r.id}
              r={r}
              pending={pending}
              t={t}
              onApprove={() => setDecisionTarget({ approval: r, decision: "approve" })}
              onReject={() => setDecisionTarget({ approval: r, decision: "reject" })}
            />
          ))}
        </div>
      )}

      <ReasonDialog
        open={decisionTarget !== null}
        title={
          decisionTarget?.decision === "approve"
            ? `${t("批准变更", "Approve Change")}: ${decisionTarget.approval.action}`
            : `${t("拒绝变更", "Reject Change")}: ${decisionTarget?.approval.action ?? ""}`
        }
        description={
          decisionTarget
            ? `${decisionTarget.approval.subject} · ${decisionTarget.approval.requester_actor}`
            : undefined
        }
        danger={decisionTarget?.decision === "reject"}
        confirmLabel={decisionTarget?.decision === "approve" ? t("批准", "Approve") : t("拒绝", "Reject")}
        busy={
          decisionTarget !== null &&
          pending === `${decisionTarget.decision}-${decisionTarget.approval.id}`
        }
        onClose={() => setDecisionTarget(null)}
        onSubmit={async (reason) => {
          if (!decisionTarget) return false;
          const { approval, decision } = decisionTarget;
          const res = await run(
            "POST",
            `/api/admin/approvals/${approval.id}/${decision}`,
            { reason },
            {
              label: `${decision}-${approval.id}`,
              success: decision === "approve" ? t("已批准", "Approved") : t("已拒绝", "Rejected"),
            },
          );
          return res !== null;
        }}
      />
    </AdminPage>
  );
}
