import { ADMIN, SITE } from "@aihot/site";
import { useT } from "../../lib/i18n";
import { useState } from "react";
import { Form, useSearchParams } from "react-router";
import type { Route } from "./+types/feedback";
import type { AdminFeedback, AdminFeedbackRow } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, Empty, FilterChips, Input, Pager, ReasonDialog, Select, Textarea, Time } from "../../features/admin/ui";



export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminFeedback>(request, `/api/admin/feedback${new URL(request.url).search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `Feedback · ${SITE.name} Admin` }];

const TONE: Record<string, "accent" | "warn" | "ok" | "muted"> = { new: "accent", triaged: "warn", replied: "ok", resolved: "ok", spam: "muted" };
/** The pool's names, offered while naming a suggestion so the same idea keeps one name. */
const IDEAS_LIST = "feedback-ideas";

function FeedbackCard({ f }: { f: AdminFeedbackRow }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const { FEEDBACK_KIND, FEEDBACK_STATUS } = adminLabels(t);
  const [note, setNote] = useState(f.note ?? "");
  const [idea, setIdea] = useState(f.idea ?? "");
  const [dialog, setDialog] = useState<null | "ban" | "email-ban" | "erase">(null);
  const base = `/api/admin/feedback/${f.id}`;
  const version = new Date(f.updated_at).toISOString();
  const edited = note !== (f.note ?? "") || idea !== (f.idea ?? "");
  return (
    <article className="rounded-panel bg-surface p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-center gap-2 text-ui-caption-lg text-ink-3">
        <span className="num font-medium text-ink-2">#{f.id}</span>
        <Badge tone={TONE[f.status] ?? "muted"}>{FEEDBACK_STATUS[f.status] ?? f.status}</Badge>
        {f.kind && <Badge tone="info">{FEEDBACK_KIND[f.kind] ?? f.kind}</Badge>}
        {f.idea && <Badge tone="muted" title={t("归入建议池的这一条", "Grouped under this suggestion")}>{f.idea}</Badge>}
        <Time at={f.created_at} />
        {f.email && <a className="text-accent" href={`mailto:${f.email}`}>{f.email}</a>}
        {f.page_url && <a className="max-w-[320px] truncate hover:text-accent" href={f.page_url} target="_blank" rel="noreferrer">{f.page_url}</a>}
        {f.from_source > 1 && <Badge tone="info" title={t("同一来源（IP 与浏览器家族的不可逆标识）", "Same source (irreversible hash of IP and browser family)")}>{t("同来源 {n} 条", "{n} from same source", { n: f.from_source })}</Badge>}
        {f.banned && <Badge tone="bad">{t("来源已封禁", "Source banned")}</Badge>}
        {f.email_banned && <Badge tone="bad">{t("邮箱已临时封禁", "Email temporarily banned")}</Badge>}
        {!f.forwarded_at && f.status === "new" && (
          <Badge tone="warn" title={f.forward_error && f.forward_error !== "pending" ? t("还没有转发到内部飞书群：{err}", "Not yet forwarded to internal Feishu group: {err}", { err: f.forward_error }) : t("还没有转发到内部飞书群", "Not yet forwarded to internal Feishu group")}>{t("未转发", "Not forwarded")}</Badge>
        )}
      </div>
      <p className="mt-2.5 whitespace-pre-wrap text-ui-body-sm leading-relaxed text-ink">{f.content}</p>
      {f.screenshot === "local" && (
        <a href={`${base}/screenshot`} target="_blank" rel="noreferrer" className="mt-2 inline-block">
          <img src={`${base}/screenshot`} alt={t("反馈截图", "Feedback screenshot")} loading="lazy" className="max-h-48 rounded-control ring-1 ring-line" />
        </a>
      )}
      {f.screenshot === "feishu" && <p className="mt-2 text-ui-caption-lg text-ink-4">{t("截图已随反馈转到内部飞书群。", "Screenshot forwarded to the internal Feishu group with feedback.")}</p>}
      {f.screenshot === "gone" && <p className="mt-2 text-ui-caption-lg text-ink-4">{t("截图未能转到飞书，已删除。", "Screenshot failed to forward to Feishu and was deleted.")}</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr_auto] sm:items-start">
        <div className="grid min-w-0 gap-2">
          <Select
            aria-label={t("处理状态", "Status")}
            value={f.status}
            disabled={!!pending}
            onChange={(e) => run("PATCH", base, { status: e.target.value, version }, { label: "status", success: t("状态已更新", "Status updated") })}
          >
            {Object.entries(FEEDBACK_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select
            aria-label={t("类型", "Type")}
            value={f.kind ?? ""}
            disabled={!!pending}
            onChange={(e) => run("PATCH", base, { kind: e.target.value || null, version }, { label: "kind", success: t("类型已更新", "Type updated") })}
          >
            <option value="">{t("未分类", "Uncategorized")}</option>
            {Object.entries(FEEDBACK_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        <div className="grid min-w-0 gap-2">
          <Textarea rows={1} className="!min-h-[38px]" placeholder={t("处理备注（仅内部可见）", "Internal note (staff only)")} value={note} onChange={(e) => setNote(e.target.value)} />
          {f.kind === "suggestion" && (
            <Input list={IDEAS_LIST} aria-label={t("归入的建议", "Grouped suggestion")} placeholder={t("归入的建议（同一需求用同一个名字）", "Group under suggestion (use one name per idea)")} value={idea} onChange={(e) => setIdea(e.target.value)} />
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="md" disabled={!edited} busy={pending === "note"} onClick={() => run("PATCH", base, { note: note || null, ...(f.kind === "suggestion" ? { idea: idea || null } : {}), version }, { label: "note", success: t("已保存", "Saved") })}>
            {t("保存", "Save")}
          </Button>
          <Button tone="ghost" onClick={() => setDialog(f.banned ? null : "ban")} disabled={f.banned} title={t("拒绝这个来源的后续反馈", "Reject future feedback from this source")}>{t("封禁来源", "Ban source")}</Button>
          {f.email && <Button tone="ghost" onClick={() => setDialog("email-ban")} disabled={f.email_banned} title={t("拒绝填写这个邮箱的反馈，48 小时后自动解除", "Reject feedback with this email; auto-expires in 48h")}>{t("临时封禁邮箱", "Temp-ban email")}</Button>}
          <Button tone="ghost" onClick={() => setDialog("erase")} title={t("按隐私说明删除提交者的资料", "Erase submitter data per privacy policy")}>{t("删除资料", "Erase data")}</Button>
        </div>
      </div>
      <ReasonDialog
        open={dialog === "ban"}
        title={t("封禁这个反馈来源", "Ban this feedback source")}
        description={t("同一来源之后提交反馈会被拒绝。来源标识不可还原成 IP。", "Future feedback from this source will be rejected. Source ID cannot be reversed to an IP.") + (ADMIN?.banNote ? ` ${ADMIN.banNote}` : "")}
        danger
        confirmLabel={t("封禁", "Ban")}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => (await run("POST", "/api/admin/feedback-bans", { sourceHash: f.source_hash, reason }, { label: "ban", success: t("已封禁", "Banned") })) !== null}
      />
      <ReasonDialog
        open={dialog === "email-ban"}
        title={t("临时封禁这个反馈邮箱", "Temporarily ban this feedback email")}
        description={t("填写这个邮箱的反馈将暂停 48 小时，换网络或浏览器也生效。邮箱未经验证，请只在确认持续滥用后使用；不会连带封禁其他邮箱或访问网页。", "Feedback with this email will be blocked for 48 hours across networks and browsers. Emails are unverified—use only for confirmed abuse; this does not block other emails or site access.")}
        danger
        confirmLabel={t("封禁 48 小时", "Ban 48h")}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => (await run("POST", "/api/admin/feedback-bans", { feedbackId: f.id, reason }, { label: "email-ban", success: t("邮箱已临时封禁 48 小时", "Email temporarily banned for 48h") })) !== null}
      />
      <ReasonDialog
        open={dialog === "erase"}
        title={t("删除提交者资料", "Erase submitter data")}
        description={t("删除正文、邮箱、页面地址和截图，只保留处理记录。不可恢复。", "Delete message, email, page URL, and screenshot, keeping only handling records. Irreversible.")}
        danger
        confirmLabel={t("删除", "Delete")}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => (await run("POST", `${base}/erase`, { reason }, { label: "erase", success: t("资料已删除", "Data erased") })) !== null}
      />
    </article>
  );
}

export default function FeedbackAdmin({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { run, pending } = useAdminAction();
  const { FEEDBACK_KIND, FEEDBACK_STATUS } = adminLabels(t);
  const { rows, counts, kinds, ideas, bans, page } = loaderData;
  const [sp] = useSearchParams();
  const [unbanTarget, setUnbanTarget] = useState<string | null>(null);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <AdminPage title={t("反馈", "Feedback")} subtitle={ADMIN?.feedbackNote}>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-2">
          <FilterChips
            param="status"
            options={[{ value: "", label: t("全部", "All"), count: total }, ...Object.entries(FEEDBACK_STATUS).map(([k, v]) => ({ value: k, label: v, count: counts[k] ?? 0 }))]}
          />
          <FilterChips
            param="kind"
            resets={["idea"]}
            options={[{ value: "", label: t("全部类型", "All types") }, ...Object.entries(FEEDBACK_KIND).map(([k, v]) => ({ value: k, label: v, count: kinds[k] ?? 0 }))]}
          />
        </div>
        <Form method="get" className="w-full max-w-xs">
          {["status", "kind", "idea"].map((k) => sp.get(k) && <input key={k} type="hidden" name={k} value={sp.get(k)!} />)}
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder={t("搜索内容、邮箱、页面", "Search content, email, URL")} aria-label={t("搜索反馈", "Search feedback")} />
        </Form>
      </div>
      {sp.get("kind") === "suggestion" && ideas.length > 0 && (
        <Card className="mb-4" title={t("建议池", "Suggestions pool")} right={t("按提出人数排序", "Sorted by supporters")}>
          <FilterChips param="idea" options={[{ value: "", label: t("全部建议", "All suggestions") }, ...ideas.map((i) => ({ value: i.idea, label: i.idea, count: i.people }))]} />
        </Card>
      )}
      <datalist id={IDEAS_LIST}>{ideas.map((i) => <option key={i.idea} value={i.idea} />)}</datalist>
      <div className="space-y-3">
        {rows.length ? rows.map((f) => <FeedbackCard key={`${f.id}-${f.updated_at}`} f={f} />) : <Card><Empty>{t("没有符合条件的反馈", "No matching feedback")}</Empty></Card>}
      </div>
      <Pager page={page} hasMore={rows.length === 50} />
      {bans.length > 0 && (
        <Card className="mt-8" title={t("反馈封禁", "Feedback bans")}>
          <ul className="space-y-2 text-ui-label">
            {bans.map((b) => (
              <li key={b.source_hash} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {b.source_hash.startsWith("email:") ? t("邮箱", "Email") : t("来源", "Source")} · <span className="break-all font-mono text-ui-caption text-ink-3">{b.source_hash}</span> · {b.reason} · {b.created_by} · {bj(b.created_at, true)}
                  {b.expires_at && <span> · {t("{time} 自动解除", "Auto-expires {time}", { time: bj(b.expires_at, true) })}</span>}
                </span>
                <Button size="sm" tone="ghost" busy={pending === `unban-${b.source_hash}`} onClick={() => setUnbanTarget(b.source_hash)}>
                  {t("解除", "Unban")}
                </Button>
              </li>
            ))}
          </ul>
          <ReasonDialog
            open={unbanTarget !== null}
            title={t("解除反馈封禁", "Lift feedback ban")}
            description={unbanTarget ? <span className="break-all font-mono text-ui-caption">{unbanTarget}</span> : undefined}
            confirmLabel={t("解除", "Unban")}
            busy={unbanTarget !== null && pending === `unban-${unbanTarget}`}
            onClose={() => setUnbanTarget(null)}
            onSubmit={async (reason) => {
              if (!unbanTarget) return false;
              const r = await run("DELETE", `/api/admin/feedback-bans/${encodeURIComponent(unbanTarget)}`, { reason }, { label: `unban-${unbanTarget}`, success: t("已解除封禁", "Unbanned") });
              return r !== null;
            }}
          />
        </Card>
      )}
    </AdminPage>
  );
}
