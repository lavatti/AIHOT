import { useState } from "react";
import { useRevalidator } from "react-router";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/data-api";
import type { AdminDataApiOverview, AdminDataApiPlan } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Empty, Field, Input, ReasonDialog, Select, Time } from "../../features/admin/ui";
import { copyText } from "../../lib/clipboard";
import { useT } from "../../lib/i18n";
import { toast } from "../../features/admin/toast";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminDataApiOverview>(request, "/api/admin/data-api");
}

export const meta: Route.MetaFunction = () => [{ title: `Data API · ${SITE.name} Admin` }];

function PlanEditorRow({ plan }: { plan: AdminDataApiPlan }) {
  const { run, pending } = useAdminAction();
  const revalidator = useRevalidator();
  const t = useT();
  const [rpm, setRpm] = useState(plan.rate_limit_rpm);
  const [quota, setQuota] = useState(plan.monthly_quota);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const changed = rpm !== plan.rate_limit_rpm || quota !== plan.monthly_quota;

  return (
    <tr className="border-b border-line-soft last:border-b-0">
      <td className="px-3 py-2 font-mono text-ui-caption">{plan.slug}</td>
      <td className="px-3 py-2 text-ink">{plan.name}</td>
      <td className="px-3 py-2">
        <Input type="number" min={1} max={100000} value={rpm} onChange={(e) => setRpm(Number(e.target.value))} className="w-28" />
      </td>
      <td className="px-3 py-2">
        <Input type="number" min={1} max={1000000000} value={quota} onChange={(e) => setQuota(Number(e.target.value))} className="w-36" />
      </td>
      <td className="px-3 py-2 text-right">
        <Button size="sm" disabled={!changed} busy={pending === `plan-${plan.slug}`} onClick={() => setConfirmOpen(true)}>
          {t("保存", "Save")}
        </Button>
        <ReasonDialog
          open={confirmOpen}
          title={`${t("修改套餐限额", "Update Plan Limits")}: ${plan.slug}`}
          description={t("将更新该套餐的每分钟请求上限与月度配额。", "Updates the per-minute rate limit and monthly quota for this plan.")}
          confirmLabel={t("确认保存", "Confirm Save")}
          busy={pending === `plan-${plan.slug}`}
          onClose={() => setConfirmOpen(false)}
          onSubmit={async (reason) => {
            const res = await run("PUT", `/api/admin/data-api/plans/${encodeURIComponent(plan.slug)}`, {
              rate_limit_rpm: rpm,
              monthly_quota: quota,
              reason,
            }, {
              label: `plan-${plan.slug}`,
              success: t("套餐限额已更新", "Plan limits updated"),
            });
            if (res !== null) revalidator.revalidate();
            return res !== null;
          }}
        />
      </td>
    </tr>
  );
}

export default function DataApiAdminPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const revalidator = useRevalidator();
  const { run, pending } = useAdminAction();
  const d = loaderData;

  const [actorLabel, setActorLabel] = useState("");
  const [orgName, setOrgName] = useState("");
  const [planSlug, setPlanSlug] = useState(d.plans[0]?.slug ?? "community");
  const [ttlDays, setTtlDays] = useState(90);
  const [createOpen, setCreateOpen] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<{ tokenId: number; label: string; nextEnabled: boolean } | null>(null);

  const planBySlug = new Map(d.plans.map((p) => [p.slug, p]));

  return (
    <AdminPage
      title={t("Data API 密钥与配额", "Data API Keys & Quotas")}
      subtitle={t("管理 B2B Data API 消费者密钥、套餐 RPM 限流与月度配额。", "Manage B2B Data API consumer keys, per-minute rate limits, monthly quotas, and usage telemetry.")}
      actions={
        <Button tone="primary" onClick={() => setCreateOpen(true)} disabled={pending !== null}>
          {t("新建 API 密钥", "Create API Key")}
        </Button>
      }
    >
      {createdSecret ? (
        <Card
          title={t("一次性 API 密钥（请立即复制）", "One-Time API Key (Copy Now)")}
          className="mb-5 border border-accent/40"
          right={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                tone="primary"
                onClick={async () => {
                  try {
                    await copyText(createdSecret);
                    toast(t("已复制密钥", "API key copied"));
                  } catch {
                    toast(t("复制失败", "Copy failed"), "error");
                  }
                }}
              >
                {t("复制", "Copy")}
              </Button>
              <Button size="sm" tone="ghost" onClick={() => setCreatedSecret(null)}>
                {t("关闭", "Dismiss")}
              </Button>
            </div>
          }
        >
          <p className="mb-2 text-ui-caption text-ink-3">
            {t("出于安全原因，明文密钥仅显示这一次。关闭后将无法再次查看。", "For security, the plaintext key is shown only once. It cannot be retrieved after dismissing.")}
          </p>
          <code className="block break-all rounded-control bg-bg-sunk p-3 font-mono text-ui-caption text-ink">{createdSecret}</code>
        </Card>
      ) : null}

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Card title={t("套餐限流与月度配额", "Plans & Rate Limits")} className="xl:col-span-2" pad={false}>
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-0 border-collapse text-left text-ui-label">
              <thead>
                <tr className="border-b border-line text-ui-caption text-ink-3">
                  <th className="px-3 py-2 font-medium">Slug</th>
                  <th className="px-3 py-2 font-medium">{t("名称", "Name")}</th>
                  <th className="px-3 py-2 font-medium">RPM</th>
                  <th className="px-3 py-2 font-medium">{t("月度配额", "Monthly Quota")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.plans.map((p) => (
                  <PlanEditorRow key={p.slug} plan={p} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title={t("本月端点用量 (UTC)", "Monthly Usage by Endpoint (UTC)")} pad={false}>
          <DataTable
            minWidth={false}
            dense
            rows={d.usageByEndpoint}
            rowKey={(u) => u.endpoint}
            empty={t("本月暂无调用记录", "No Data API calls this month")}
            columns={[
              { key: "e", label: t("端点", "Endpoint"), render: (u) => <span className="font-mono text-ui-caption">{u.endpoint}</span> },
              { key: "r", label: t("请求", "Requests"), align: "right", render: (u) => num(u.requests_month) },
              { key: "err", label: t("错误", "Errors"), align: "right", render: (u) => <span className={u.errors_month > 0 ? "text-hot" : ""}>{num(u.errors_month)}</span> },
            ]}
          />
        </Card>
      </div>

      <Card title={t("已绑定 Data API 密钥", "Bound Data API Keys")} pad={false}>
        {d.keys.length === 0 ? (
          <Empty>{t("暂无 Data API 密钥，点击右上角创建。", "No Data API keys yet. Click 'Create API Key' above.")}</Empty>
        ) : (
          <DataTable
            minWidth={false}
            rows={d.keys}
            rowKey={(k) => k.token_id}
            columns={[
              {
                key: "k",
                label: t("密钥标识", "Key Label"),
                render: (k) => (
                  <div>
                    <div className="font-medium text-ink">{k.actor_label}</div>
                    <div className="font-mono text-ui-caption-md text-ink-4">{k.token_prefix}… {k.org_name ? `· ${k.org_name}` : ""}</div>
                  </div>
                ),
              },
              { key: "p", label: t("套餐", "Plan"), render: (k) => <Badge tone="accent">{k.plan_slug}</Badge> },
              {
                key: "s",
                label: t("状态", "Status"),
                render: (k) => k.revoked_at
                  ? <Badge tone="bad">{t("已吊销", "Revoked")}</Badge>
                  : k.enabled
                    ? <Badge tone="ok">{t("启用", "Active")}</Badge>
                    : <Badge tone="warn">{t("已暂停", "Paused")}</Badge>,
              },
              {
                key: "u",
                label: t("本月用量 / 配额", "Month Used / Quota"),
                align: "right",
                render: (k) => {
                  const limit = planBySlug.get(k.plan_slug)?.monthly_quota ?? 0;
                  return <span className="num">{num(k.used_month)} / {num(limit)}</span>;
                },
              },
              { key: "err", label: t("错误", "Errors"), align: "right", render: (k) => num(k.errors_month) },
              { key: "last", label: t("最近使用", "Last Used"), render: (k) => <Time at={k.last_used_at} /> },
              {
                key: "act",
                label: t("操作", "Actions"),
                align: "right",
                render: (k) => !k.revoked_at ? (
                  <Button
                    size="sm"
                    tone={k.enabled ? "ghost" : "primary"}
                    onClick={() => setToggleTarget({ tokenId: k.token_id, label: k.actor_label, nextEnabled: !k.enabled })}
                  >
                    {k.enabled ? t("暂停", "Pause") : t("启用", "Enable")}
                  </Button>
                ) : null,
              },
            ]}
          />
        )}
      </Card>

      <ReasonDialog
        open={createOpen}
        title={t("新建 Data API 密钥", "Create Data API Key")}
        description={t("将签发一个仅具备 data:read 权限并绑定所选套餐的服务令牌。", "Issues a service token scoped strictly to data:read and bound to the selected Data API plan.")}
        confirmLabel={t("创建密钥", "Create Key")}
        busy={pending === "create-data-key"}
        onClose={() => setCreateOpen(false)}
        onSubmit={async (reason) => {
          const res = await run<{ plaintextToken: string }>("POST", "/api/admin/data-api/keys", {
            actorLabel,
            orgName,
            planSlug,
            ttlDays,
            reason,
          }, {
            label: "create-data-key",
            success: t("Data API 密钥已创建", "Data API key created"),
          });
          if (res?.plaintextToken) {
            setCreatedSecret(res.plaintextToken);
            setActorLabel("");
            setOrgName("");
            revalidator.revalidate();
            return true;
          }
          return false;
        }}
      >
        <div className="mb-3 space-y-3">
          <Field label={t("密钥标识 (字母/数字/连字符)", "Key Label (alphanumeric/dash)")}>
            <Input value={actorLabel} onChange={(e) => setActorLabel(e.target.value)} placeholder="partner-analytics-1" />
          </Field>
          <Field label={t("组织名称（可选）", "Organization Name (optional)")}>
            <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Acme Workforce Analytics" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("套餐", "Plan")}>
              <Select value={planSlug} onChange={(e) => setPlanSlug(e.target.value)}>
                {d.plans.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label={t("有效期 (天)", "TTL (days)")}>
              <Input type="number" min={1} max={365} value={ttlDays} onChange={(e) => setTtlDays(Number(e.target.value))} />
            </Field>
          </div>
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={toggleTarget !== null}
        title={toggleTarget?.nextEnabled ? `${t("启用密钥", "Enable Key")}: ${toggleTarget.label}` : `${t("暂停密钥", "Pause Key")}: ${toggleTarget?.label ?? ""}`}
        description={t("将立即生效并记录到审计日志。", "Takes effect immediately and is recorded in the audit log.")}
        confirmLabel={t("确认", "Confirm")}
        busy={pending === "toggle-data-key"}
        onClose={() => setToggleTarget(null)}
        onSubmit={async (reason) => {
          if (!toggleTarget) return false;
          const res = await run("PATCH", `/api/admin/data-api/keys/${toggleTarget.tokenId}`, {
            enabled: toggleTarget.nextEnabled,
            reason,
          }, {
            label: "toggle-data-key",
            success: t("密钥状态已更新", "Data API key status updated"),
          });
          if (res !== null) revalidator.revalidate();
          return res !== null;
        }}
      />
    </AdminPage>
  );
}
