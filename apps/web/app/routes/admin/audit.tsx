import { SITE } from "@aihot/site";
import { Form, useSearchParams } from "react-router";
import type { Route } from "./+types/audit";
import type { AdminAudit } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Input, Json, Pager, Select } from "../../features/admin/ui";
import { Link } from "../../lib/link";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminAudit>(request, `/api/admin/audit${new URL(request.url).search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `Audit Log · ${SITE.name} Admin` }];

function subjectLink(subject: string | null) {
  if (!subject) return null;
  const [kind, id] = [subject.slice(0, subject.indexOf(":")), subject.slice(subject.indexOf(":") + 1)];
  if (kind === "content") return <Link className="text-accent" to={`/admin/content/${id}`}>{subject}</Link>;
  if (kind === "source") return <Link className="text-accent" to={`/admin/sources/${encodeURIComponent(id)}`}>{subject}</Link>;
  return <span className="font-mono text-ui-caption">{subject}</span>;
}

export default function Audit({ loaderData }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const t = useT();
  return (
    <AdminPage title={t("审计记录", "Audit Log")} subtitle={t("所有人工与代理操作：谁、何时、改了什么、为什么。", "All human and agent actions: who, when, what changed, and why.")}>
      <Form method="get" className="mb-4 flex flex-wrap gap-2">
        <Input className="max-w-xs" name="action" defaultValue={sp.get("action") ?? ""} placeholder={t("操作前缀，例如 content. 或 source.", "Action prefix, e.g. content. or source.")} aria-label={t("按操作筛选", "Filter by action")} />
        <Input className="max-w-xs" name="subject" defaultValue={sp.get("subject") ?? ""} placeholder={t("对象，例如 source:ilo", "Subject, e.g. source:ilo")} aria-label={t("按对象筛选", "Filter by subject")} />
        <Select className="w-36" name="actorType" defaultValue={sp.get("actorType") ?? ""} aria-label="Actor type">
          <option value="">{t("全部主体", "All actors")}</option>
          <option value="human">human</option>
          <option value="agent">agent</option>
          <option value="system">system</option>
        </Select>
        <Select className="w-36" name="result" defaultValue={sp.get("result") ?? ""} aria-label="Result">
          <option value="">{t("全部结果", "All results")}</option>
          <option value="success">success</option>
          <option value="rejected">rejected</option>
          <option value="conflict">conflict</option>
          <option value="failed">failed</option>
        </Select>
        <Button type="submit" size="sm">{t("筛选", "Filter")}</Button>
      </Form>
      <Card pad={false}>
        <DataTable
          rows={loaderData.rows}
          rowKey={(r) => r.id}
          empty={t("没有记录", "No records")}
          columns={[
            { key: "t", label: t("时间", "Time"), render: (r) => <span className="num whitespace-nowrap">{bj(r.created_at, true)}</span> },
            { key: "a", label: t("操作", "Action"), render: (r) => <span className="font-mono text-ui-caption-lg text-ink">{r.action}</span> },
            { key: "s", label: t("对象", "Subject"), render: (r) => subjectLink(r.subject) },
            { key: "who", label: t("操作人", "Actor"), render: (r) => <span className="font-mono text-ui-caption">{r.actor}</span> },
            { key: "type", label: t("主体", "Type"), render: (r) => <Badge tone={r.actor_type === "agent" ? "accent" : "muted"}>{r.actor_type ?? "human"}</Badge> },
            { key: "res", label: t("结果", "Result"), render: (r) => <Badge tone={r.result === "rejected" || r.result === "failed" ? "bad" : "ok"}>{r.result ?? "success"}</Badge> },
            { key: "r", label: t("原因", "Reason"), render: (r) => <span className="text-ink-2">{r.reason}</span> },
            { key: "d", label: t("变化", "Diff"), render: (r) => (r.before || r.after ? <Json value={{ before: r.before, after: r.after, approval_ref: r.approval_ref }} label={t("前后", "Before/After")} /> : null) },
          ]}
        />
      </Card>
      <Pager page={loaderData.page} hasMore={loaderData.rows.length === 100} />
    </AdminPage>
  );
}
