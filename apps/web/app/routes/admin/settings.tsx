import { ADMIN, SITE } from "@aihot/site";
import { useRef, useState } from "react";
import type { Route } from "./+types/settings";
import type { AdminSettings } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, DataTable, Input, ReasonDialog } from "../../features/admin/ui";
import { toast } from "../../features/admin/toast";
import { useT } from "../../lib/i18n";


export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminSettings>(request, "/api/admin/settings");
}

export const meta: Route.MetaFunction = () => [{ title: `Settings · ${SITE.name} Admin` }];

function QrSlot({ slot, label, src }: { slot: "wechatQr" | "feishuQr"; label: string; src: string | null }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-4">
      {src ? <img src={src} alt={label} className="size-28 rounded-card bg-white object-contain p-1.5 ring-1 ring-line" /> : <div className="flex size-28 shrink-0 items-center justify-center rounded-card bg-surface text-sm text-ink-4 ring-1 ring-line">{t("未设置", "Not set")}</div>}
      <div>
        <div className="text-ui-body-sm font-medium text-ink">{label}</div>
        <div className="mt-0.5 break-all font-mono text-ui-caption-md text-ink-4">{src}</div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) return toast(t("图片最大 2MB", "Image must be 2 MB or smaller"), "error");
            const image = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            setPendingImage(image);
          }}
        />
        <Button className="mt-2" size="sm" busy={pending === `qr-${slot}`} onClick={() => input.current?.click()}>{t("更换图片", "Replace image")}</Button>
        <ReasonDialog
          open={pendingImage !== null}
          title={`${t("更换图片", "Replace image")}: ${label}`}
          description={t("确认更新关于页展示的联系二维码。", "Confirm updating the contact QR image shown on the About page.")}
          confirmLabel={t("确认更换", "Confirm replace")}
          busy={pending === `qr-${slot}`}
          onClose={() => setPendingImage(null)}
          onSubmit={async (reason) => {
            if (!pendingImage) return false;
            const r = await run("POST", "/api/admin/settings/contact-qr", { slot, image: pendingImage, reason }, { label: `qr-${slot}`, success: t("{label}已更换，关于页 5 分钟内更新", "{label} updated; About page refreshes within 5 minutes", { label }) });
            return r !== null;
          }}
        />
      </div>
    </div>
  );
}

function BudgetRow({ b }: { b: AdminSettings["budgets"][number] }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const [v, setV] = useState({ perMinute: b.per_minute, perHour: b.per_hour, perDay: b.per_day });
  const [open, setOpen] = useState(false);
  const changed = v.perMinute !== b.per_minute || v.perHour !== b.per_hour || v.perDay !== b.per_day;
  return (
    <tr className="border-b border-line/70 last:border-0">
      <td className="px-3 py-2 font-mono text-ui-caption-lg">{b.service}</td>
      {(["perMinute", "perHour", "perDay"] as const).map((k) => (
        <td key={k} className="px-3 py-2">
          <Input type="number" min={0} className="!w-24 !py-1 text-right" value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
        </td>
      ))}
      <td className="num px-3 py-2 text-right text-ink-3">{num(b.used_hour)} / {num(b.used_day)}</td>
      <td className="px-3 py-2 text-right">
        <Button size="sm" tone="primary" disabled={!changed} onClick={() => setOpen(true)}>{t("保存", "Save")}</Button>
        <ReasonDialog
          open={open}
          title={t("调整 {service} 的请求上限", "Adjust rate limit for {service}", { service: b.service })}
          description={t("上限是付费请求的熔断：超过后请求暂停并按窗口重试。填 0 表示立即停用这个服务。", "Rate limits act as a circuit breaker for paid requests: once exceeded, calls pause and retry per window. Enter 0 to disable this service immediately.") + (ADMIN?.budgetNote ? ` ${ADMIN.budgetNote}` : "")}
          confirmLabel={t("保存", "Save")}
          busy={pending === "budget"}
          onClose={() => setOpen(false)}
          onSubmit={async (reason) => (await run("PUT", `/api/admin/budgets/${encodeURIComponent(b.service)}`, { ...v, reason }, { label: "budget", success: t("上限已更新", "Limit updated") })) !== null}
        />
      </td>
    </tr>
  );
}

function TargetToggle({ target, label }: { target: AdminSettings["targets"][number]; label: string }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const [open, setOpen] = useState(false);
  const actionLabel = target.enabled ? t("停用", "Disable") : t("启用", "Enable");
  return (
    <>
      <Button size="sm" tone={target.enabled ? "danger" : "primary"} onClick={() => setOpen(true)}>{actionLabel}</Button>
      <ReasonDialog
        open={open}
        title={`${actionLabel}: ${label}`}
        description={target.enabled ? t("停用后新的推送不再发往这个群。", "Once disabled, new notifications will no longer be sent to this destination.") : t("启用时间会被记录：启用之前的内容不会补推。开发与彩排环境即使启用也不会真的发出。", "Activation time is recorded: earlier items are not backfilled. Dev and staging environments never send real notifications even when enabled.")}
        danger={target.enabled}
        confirmLabel={actionLabel}
        busy={pending === "target"}
        onClose={() => setOpen(false)}
        onSubmit={async (reason) => (await run("POST", `/api/admin/notify-targets/${encodeURIComponent(target.key)}`, { enabled: !target.enabled, reason }, { label: "target", success: t("已更新", "Updated") })) !== null}
      />
    </>
  );
}

export default function SettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  const t = useT();
  const { NOTIFY_TARGET_LABEL } = adminLabels(t);
  const targetLabel = (target: AdminSettings["targets"][number]) => NOTIFY_TARGET_LABEL[target.key] ?? target.note ?? target.key;
  return (
    <AdminPage title={t("设置", "Settings")} subtitle={t("不改代码即可替换的运营设置。每次修改都写入审计记录。", "Operational settings configurable without code changes. Every change is recorded in the audit log.")}>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={t("关于页二维码", "About page QR codes")}>
          <div className="space-y-5">
            <QrSlot slot="wechatQr" label={t("微信公众号二维码", "WeChat Official Account QR")} src={s.contact.wechatQr} />
            <QrSlot slot="feishuQr" label={t("飞书群二维码", "Feishu group QR")} src={s.contact.feishuQr} />
          </div>
        </Card>
        <Card title={t("通知目的地", "Notification destinations")} pad={false}>
          <div className="overflow-x-auto">
            <DataTable
              rows={s.targets}
              rowKey={(target) => target.key}
              columns={[
                { key: "k", label: t("目的地", "Destination"), render: (target) => <div><div className="font-medium text-ink">{targetLabel(target)}</div><div className="break-all font-mono text-ui-caption-md text-ink-4">{target.key} · {target.config_ref}</div></div> },
                { key: "e", label: t("状态", "Status"), render: (target) => (target.enabled ? <Badge tone="ok">{t("启用于 {time}", "Enabled at {time}", { time: bj(target.enabled_at) })}</Badge> : <Badge>{t("停用", "Disabled")}</Badge>) },
                { key: "d", label: t("7 天投递", "7d Deliveries"), align: "right", render: (target) => num(target.deliveries_7d) },
                { key: "a", label: "", align: "right", render: (target) => <TargetToggle target={target} label={targetLabel(target)} /> },
              ]}
            />
          </div>
        </Card>
      </div>
      <Card className="mt-5" title={t("付费请求上限", "Paid request limits")} right={<span>{t("已用：近 1 小时 / 近 24 小时", "Used: last 1h / last 24h")}</span>} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-ui-label">
            <thead>
              <tr className="border-b border-line text-left text-ui-caption text-ink-3">
                <th className="px-3 py-2 font-medium">{t("服务", "Service")}</th>
                <th className="px-3 py-2 font-medium">{t("每分钟", "Per minute")}</th>
                <th className="px-3 py-2 font-medium">{t("每小时", "Per hour")}</th>
                <th className="px-3 py-2 font-medium">{t("每天", "Per day")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("已用", "Used")}</th>
                <th />
              </tr>
            </thead>
            <tbody>{s.budgets.map((b) => <BudgetRow key={`${b.service}-${b.updated_at}`} b={b} />)}</tbody>
          </table>
        </div>
      </Card>
    </AdminPage>
  );
}
