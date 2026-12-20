import { useState } from "react";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/tokens";
import { AGENT_ALLOWED_SCOPES, type AdminServiceToken, type AdminServiceTokenCreated } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input } from "../../features/admin/ui";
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
  const [editReason, setEditReason] = useState("");

  function toggleScope(scope: string) {
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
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

  function startEditScopes(tok: AdminServiceToken) {
    setEditingToken(tok);
    setEditScopes([...tok.scopes]);
    setEditReason("");
  }

  function toggleEditScope(scope: string) {
    setEditScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  async function handleSaveScopes(e: React.FormEvent) {
    e.preventDefault();
    if (!editingToken) return;
    const res = await run("PATCH", `/api/admin/tokens/${editingToken.id}`, {
      scopes: editScopes,
      reason: editReason.trim() || "Updated scopes via Admin UI",
    }, { label: `edit-scopes-${editingToken.id}` });
    if (res) {
      setEditingToken(null);
      setEditReason("");
    }
  }

  async function handleRevoke(id: number) {
    await run("DELETE", `/api/admin/tokens/${id}`, { reason: "Revoked via Admin UI" }, { label: `revoke-${id}` });
  }

  return (
    <AdminPage
      title={t("服务令牌", "Service Tokens")}
      subtitle={t("为 AI Agent 签发受限令牌（仅显示一次明文），支持即时吊销。L0/L3 权限不可授予代理。", "Issue scoped tokens for AI agents (plaintext shown once) with immediate revocation. L0/L3 scopes cannot be granted to agents.")}
    >
      {issuedSecret && (
        <Card title={t("新令牌明文（仅显示一次）", "New Token Secret (Shown Once)")} className="mb-6 border-accent/40 bg-accent-soft/30">
          <p className="mb-2 text-ui-label text-ink-2">
            {t("请立即复制保存，关闭后无法再次查看（如需恢复必须重新签发）：", "Important: Copy and save this secret now. Once dismissed, it cannot be retrieved again and you will need to issue a new token:")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code data-testid="issued-token-secret" className="select-all rounded bg-surface px-3 py-1.5 font-mono text-ui-caption-lg text-ink ring-1 ring-line">{issuedSecret}</code>
            <Button size="sm" tone={copyStatus === "copied" ? "primary" : undefined} onClick={handleCopySecret}>
              {copyStatus === "copied" ? t("已复制", "Copied ✓") : t("复制", "Copy")}
            </Button>
            <Button size="sm" tone={confirmDismiss ? "danger" : "ghost"} onClick={handleDismissSecret}>
              {confirmDismiss ? t("确认未复制仍关闭", "Confirm Dismiss Without Copying") : t("关闭", "Dismiss")}
            </Button>
          </div>
          {copyStatus === "failed" && (
            <p className="mt-2 text-ui-caption text-danger">
              {t("自动复制失败，请手动选中上方密钥复制。", "Automatic copy failed in this browser context. Please select the token above and copy it manually (Ctrl+C / Cmd+C).")}
            </p>
          )}
        </Card>
      )}

      {editingToken && (
        <Card title={`${t("编辑令牌权限", "Edit Scopes")}: ${editingToken.actor_label}`} className="mb-6 border-accent/40">
          <form onSubmit={handleSaveScopes} className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {AGENT_ALLOWED_SCOPES.map((s) => {
                const active = editScopes.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleEditScope(s)}
                    className={`rounded-full px-2.5 py-1 font-mono text-ui-caption transition ${active ? "bg-accent text-white" : "bg-bg-sunk text-ink-3 ring-1 ring-line hover:text-ink"}`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            <Field label={t("修改原因", "Reason")}>
              <Input value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="Adjust scopes for Pilot v1" />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" tone="primary" disabled={pending === `edit-scopes-${editingToken.id}` || editScopes.length === 0}>
                {t("保存权限", "Save Scopes")}
              </Button>
              <Button type="button" tone="ghost" onClick={() => setEditingToken(null)}>
                {t("取消", "Cancel")}
              </Button>
            </div>
          </form>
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
                    onClick={() => toggleScope(s)}
                    className={`rounded-full px-2.5 py-1 font-mono text-ui-caption transition ${active ? "bg-accent text-white" : "bg-bg-sunk text-ink-3 ring-1 ring-line hover:text-ink"}`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </Field>
          <Button type="submit" tone="primary" disabled={pending === "create-token" || !actorLabel.trim() || selectedScopes.length === 0}>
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
            { key: "label", label: t("标识", "Label"), render: (r) => <span className="font-mono text-ink">{r.actor_label}</span> },
            { key: "prefix", label: t("前缀", "Prefix"), render: (r) => <span className="font-mono text-ui-caption">{r.token_prefix}</span> },
            { key: "scopes", label: "Scopes", render: (r) => <span className="font-mono text-ui-caption">{r.scopes.join(", ")}</span> },
            { key: "exp", label: t("到期时间", "Expires"), render: (r) => <span className="num whitespace-nowrap">{bj(r.expires_at, true)}</span> },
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
              render: (r) => !r.revoked_at ? (
                <div className="flex flex-wrap gap-2">
                  {new Date(r.expires_at).getTime() > Date.now() && (
                    <Button size="sm" onClick={() => startEditScopes(r)}>
                      {t("编辑权限", "Edit Scopes")}
                    </Button>
                  )}
                  <Button size="sm" tone="danger" disabled={pending === `revoke-${r.id}`} onClick={() => handleRevoke(r.id)}>
                    {t("吊销", "Revoke")}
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
