import { useState } from "react";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/tokens";
import { AGENT_ALLOWED_SCOPES, type AdminServiceToken, type AdminServiceTokenCreated } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input, ReasonDialog, Time } from "../../features/admin/ui";
import { copyText } from "../../lib/clipboard";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<{ rows: AdminServiceToken[] }>(request, "/api/admin/tokens");
}

export const meta: Route.MetaFunction = () => [{ title: `Service Tokens · ${SITE.name} Admin` }];

export default function ServiceTokensPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { run, pending } = useAdminAction();
  const [actorLabel, setActorLabel] = useState("");
  const [ttlDays, setTtlDays] = useState("30");
  const [reason, setReason] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["ops:read", "sources:read", "sources:draft"]);
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [confirmDismiss, setConfirmDismiss] = useState(false);

  const [editingToken, setEditingToken] = useState<AdminServiceToken | null>(null);
  const [editScopes, setEditScopes] = useState<string[]>([]);
  const [revokingToken, setRevokingToken] = useState<AdminServiceToken | null>(null);

  function toggleScope(scope: string) {
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  function toggleEditScope(scope: string) {
    setEditScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await run<AdminServiceTokenCreated>("POST", "/api/admin/tokens", {
      actorLabel,
      scopes: selectedScopes,
      ttlDays: Number(ttlDays) || 30,
      reason: reason || "Issued via Admin UI",
    }, { label: "create-token" });
    if (res?.plaintextToken) {
      setIssuedSecret(res.plaintextToken);
      setCopyStatus("idle");
      setConfirmDismiss(false);
      setActorLabel("");
      setReason("");
    }
  }

  async function handleCopySecret() {
    if (!issuedSecret) return;
    try {
      await copyText(issuedSecret);
      setCopyStatus("copied");
      setConfirmDismiss(false);
    } catch {
      setCopyStatus("failed");
    }
  }

  function handleDismissSecret() {
    if (copyStatus !== "copied" && !confirmDismiss) {
      setConfirmDismiss(true);
      return;
    }
    setIssuedSecret(null);
    setCopyStatus("idle");
    setConfirmDismiss(false);
  }

  function openEditScopes(tok: AdminServiceToken) {
    setEditingToken(tok);
    setEditScopes([...tok.scopes]);
  }

  return (
    <AdminPage
      title={t("服务令牌", "Service Tokens")}
      subtitle={t("为 AI Agent 签发受限令牌（仅显示一次明文），支持即时吊销。L0/L3 权限不可授予代理。", "Issue scoped tokens for AI agents (plaintext shown once) with immediate revocation. L0/L3 scopes cannot be granted to agents.")}
    >
      {issuedSecret && (
        <Card title={t("新令牌明文（仅显示一次）", "New Token Secret (Shown Once)")} className="mb-6 ring-accent/40 bg-accent-soft/30">
          <p className="mb-2 text-ui-label text-ink-2">
            {t("请立即复制保存，关闭后无法再次查看（如需恢复必须重新签发）：", "Important: Copy and save this secret now. Once dismissed, it cannot be retrieved again and you will need to issue a new token:")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code data-testid="issued-token-secret" className="select-all break-all rounded-control bg-surface px-3 py-1.5 font-mono text-ui-caption-lg text-ink ring-1 ring-line">
              {issuedSecret}
            </code>
            <Button size="sm" tone={copyStatus === "copied" ? "primary" : "secondary"} onClick={handleCopySecret}>
              {copyStatus === "copied" ? t("已复制", "Copied ✓") : t("复制", "Copy")}
            </Button>
            <Button size="sm" tone={confirmDismiss ? "danger" : "ghost"} onClick={handleDismissSecret}>
              {confirmDismiss ? t("确认未复制仍关闭", "Confirm Dismiss Without Copying") : t("关闭", "Dismiss")}
            </Button>
          </div>
          {copyStatus === "failed" && (
            <p className="mt-2 text-ui-caption text-hot">
              {t("自动复制失败，请手动选中上方密钥复制。", "Automatic copy failed in this browser context. Please select the token above and copy it manually (Ctrl+C / Cmd+C).")}
            </p>
          )}
        </Card>
      )}

      <Card title={t("签发新令牌", "Issue Service Token")} className="mb-6">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("代理标识", "Agent Label")}>
              <Input value={actorLabel} onChange={(e) => setActorLabel(e.target.value)} placeholder="labourlens-ops" required />
            </Field>
            <Field label={t("有效期（天）", "TTL (days)")}>
              <Input type="number" min={1} max={365} value={ttlDays} onChange={(e) => setTtlDays(e.target.value)} required />
            </Field>
            <Field label={t("签发原因", "Reason")}>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Stage 2A operations" />
            </Field>
          </div>
          <Field label={t("允许的 Scope（仅限 L1/L2）", "Allowed Scopes (L1/L2 only)")}>
            <div className="mt-1 flex flex-wrap gap-2">
              {AGENT_ALLOWED_SCOPES.map((s) => {
                const active = selectedScopes.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleScope(s)}
                    className={`rounded-full px-2.5 py-1 font-mono text-ui-caption transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${active ? "bg-accent text-accent-contrast" : "bg-bg-sunk text-ink-3 ring-1 ring-line hover:text-ink"}`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </Field>
          <Button type="submit" tone="primary" busy={pending === "create-token"} disabled={!actorLabel.trim() || selectedScopes.length === 0}>
            {t("创建令牌", "Create Token")}
          </Button>
        </form>
      </Card>

      <Card title={t("已签发令牌", "Issued Tokens")} pad={false}>
        <DataTable
          rows={loaderData.rows}
          rowKey={(r) => r.id}
          empty={t("暂无服务令牌", "No service tokens")}
          columns={[
            {
              key: "label",
              label: t("标识", "Agent"),
              render: (r) => (
                <div className="min-w-[140px]">
                  <div className="font-mono text-ui-label font-medium text-ink">{r.actor_label}</div>
                  <div className="font-mono text-ui-caption-md text-ink-4">{r.token_prefix}</div>
                </div>
              ),
            },
            {
              key: "scopes",
              label: "Scopes",
              render: (r) => (
                <div className="flex max-w-[340px] flex-wrap gap-1">
                  {r.scopes.map((s) => (
                    <Badge key={s} tone="muted">
                      <span className="font-mono">{s}</span>
                    </Badge>
                  ))}
                </div>
              ),
            },
            {
              key: "used",
              label: t("最近使用", "Last Used"),
              render: (r) => <Time at={r.last_used_at} />,
            },
            {
              key: "exp",
              label: t("到期时间", "Expires"),
              render: (r) => <Time at={r.expires_at} />,
            },
            {
              key: "status",
              label: t("状态", "Status"),
              render: (r) => r.revoked_at
                ? <Badge tone="bad">{t("已吊销", "Revoked")}</Badge>
                : new Date(r.expires_at).getTime() <= Date.now()
                  ? <Badge tone="warn">{t("已过期", "Expired")}</Badge>
                  : <Badge tone="ok">{t("有效", "Active")}</Badge>,
            },
            {
              key: "act",
              label: t("操作", "Action"),
              align: "right",
              render: (r) => !r.revoked_at ? (
                <div className="inline-flex shrink-0 items-center justify-end gap-1.5 whitespace-nowrap">
                  {new Date(r.expires_at).getTime() > Date.now() && (
                    <Button size="sm" tone="secondary" onClick={() => openEditScopes(r)}>
                      {t("编辑权限", "Edit Scopes")}
                    </Button>
                  )}
                  <Button size="sm" tone="danger" busy={pending === `revoke-${r.id}`} onClick={() => setRevokingToken(r)}>
                    {t("吊销", "Revoke")}
                  </Button>
                </div>
              ) : null,
            },
          ]}
        />
      </Card>

      <ReasonDialog
        open={editingToken !== null}
        title={editingToken ? `${t("编辑令牌权限", "Edit Scopes")}: ${editingToken.actor_label}` : ""}
        description={t("更新后立即生效，L0/L3 权限不可授予代理。", "Changes apply immediately. L0/L3 scopes cannot be granted to agents.")}
        confirmLabel={t("保存权限", "Save Scopes")}
        busy={editingToken !== null && pending === `edit-scopes-${editingToken.id}`}
        onClose={() => setEditingToken(null)}
        onSubmit={async (editReason) => {
          if (!editingToken || editScopes.length === 0) return false;
          const res = await run("PATCH", `/api/admin/tokens/${editingToken.id}`, {
            scopes: editScopes,
            reason: editReason,
          }, { label: `edit-scopes-${editingToken.id}`, success: t("权限已更新", "Scopes updated") });
          return res !== null;
        }}
      >
        <div className="flex flex-wrap gap-2">
          {AGENT_ALLOWED_SCOPES.map((s) => {
            const active = editScopes.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={active}
                onClick={() => toggleEditScope(s)}
                className={`rounded-full px-2.5 py-1 font-mono text-ui-caption transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${active ? "bg-accent text-accent-contrast" : "bg-bg-sunk text-ink-3 ring-1 ring-line hover:text-ink"}`}
              >
                {s}
              </button>
            );
          })}
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={revokingToken !== null}
        title={revokingToken ? `${t("吊销令牌", "Revoke Token")}: ${revokingToken.actor_label}` : ""}
        description={t("吊销后该令牌将立即失效且无法恢复。", "Revoking immediately invalidates this token and cannot be undone.")}
        danger
        confirmLabel={t("吊销", "Revoke")}
        busy={revokingToken !== null && pending === `revoke-${revokingToken.id}`}
        onClose={() => setRevokingToken(null)}
        onSubmit={async (revokeReason) => {
          if (!revokingToken) return false;
          const res = await run("DELETE", `/api/admin/tokens/${revokingToken.id}`, { reason: revokeReason }, { label: `revoke-${revokingToken.id}`, success: t("已吊销", "Revoked") });
          return res !== null;
        }}
      />
    </AdminPage>
  );
}
