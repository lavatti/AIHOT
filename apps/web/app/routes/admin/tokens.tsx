import { useState } from "react";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/tokens";
import { AGENT_ALLOWED_SCOPES, type AdminServiceToken, type AdminServiceTokenCreated } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input } from "../../features/admin/ui";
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
      setActorLabel("");
      setReason("");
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
          <p className="mb-2 text-ui-label text-ink-2">{t("请立即复制保存，关闭后无法再次查看：", "Copy this secret now; it cannot be retrieved again:")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code data-testid="issued-token-secret" className="rounded bg-surface px-3 py-1.5 font-mono text-ui-caption-lg text-ink ring-1 ring-line">{issuedSecret}</code>
            <Button size="sm" onClick={() => navigator.clipboard?.writeText(issuedSecret)}>{t("复制", "Copy")}</Button>
            <Button size="sm" tone="ghost" onClick={() => setIssuedSecret(null)}>{t("关闭", "Dismiss")}</Button>
          </div>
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
                <Button size="sm" tone="danger" disabled={pending === `revoke-${r.id}`} onClick={() => handleRevoke(r.id)}>
                  {t("吊销", "Revoke")}
                </Button>
              ) : null,
            },
          ]}
        />
      </Card>
    </AdminPage>
  );
}
