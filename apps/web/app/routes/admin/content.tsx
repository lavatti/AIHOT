import { SITE } from "@aihot/site";
import { Form, useSearchParams } from "react-router";
import type { Route } from "./+types/content";
import type { AdminContentRow, AdminContentSearch } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, DataTable, Empty, Input, Time } from "../../features/admin/ui";
import { Link, useNavigate } from "../../lib/link";
import { useT } from "../../lib/i18n";


export async function loader({ request }: Route.LoaderArgs) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (!q) return { q, rows: [] as AdminContentRow[] };
  const { rows } = await adminGet<AdminContentSearch>(request, `/api/admin/content?q=${encodeURIComponent(q)}`);
  return { q, rows };
}

export const meta: Route.MetaFunction = () => [{ title: `Content Diagnostics · ${SITE.name} Admin` }];

export default function Content({ loaderData }: Route.ComponentProps) {
  const { q, rows } = loaderData;
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const t = useT();
  const { VISIBILITY_LABEL } = adminLabels(t);
  return (
    <AdminPage title={t("内容诊断", "Content Diagnostics")} subtitle={t("按 ID、原文链接或标题找到任何一条内容，看它从信源到公开出口的完整链路；下架、仅摘要、人工修正和重处理都在详情页。", "Find any item by ID, URL, or title to inspect its full pipeline; takedowns, summary-only, edits, and reprocessing live on the detail page.")}>
      <Form method="get" className="mb-5 flex max-w-2xl gap-2">
        <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder={t("内容 ID、URL 或标题关键词", "Item ID, URL, or title keyword")} aria-label={t("搜索内容", "Search content")} autoFocus />
        <Button type="submit" tone="primary">{t("查找", "Find")}</Button>
      </Form>
      {q && (
        <Card pad={false} title={t(`“${q}” 的结果`, `Results for "${q}"`)} right={<span>{rows.length === 50 ? t("仅显示最近 50 条", "Showing latest 50") : t(`${rows.length} 条`, `${rows.length} items`)}</span>}>
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={(r) => navigate(`/admin/content/${r.id}`)}
            empty={t("没有找到。URL 会先规范化再比对；标题支持中英文片段。", "No matches found.")}
            columns={[
              {
                key: "t",
                label: t("标题", "Title"),
                render: (r) => (
                  <div className="min-w-[320px]">
                    <Link to={`/admin/content/${r.id}`} className="font-medium text-ink hover:text-accent" onClick={(e) => e.stopPropagation()}>{r.title}</Link>
                    <div className="font-mono text-ui-caption-md text-ink-4">{r.id}</div>
                  </div>
                ),
              },
              { key: "src", label: t("信源", "Source"), render: (r) => <span className="whitespace-nowrap">{r.source}</span> },
              {
                key: "st",
                label: t("状态", "Status"),
                render: (r) => (
                  <span className="flex flex-wrap gap-1">
                    {r.selected && <Badge tone="accent">{t("精选", "Top Pick")}</Badge>}
                    {r.visibility && <Badge tone={r.visibility === "public" ? "muted" : "warn"}>{VISIBILITY_LABEL[r.visibility] ?? r.visibility}</Badge>}
                    {!r.visibility && <Badge>{r.processing_state}</Badge>}
                  </span>
                ),
              },
              { key: "sc", label: t("分数", "Score"), align: "right", render: (r) => r.score ?? "—" },
              { key: "d", label: t("发现", "Discovered"), render: (r) => <Time at={r.discovered_at} /> },
            ]}
          />
        </Card>
      )}
      {!q && <Empty>{t("输入 ID、链接或标题开始查找。", "Enter an ID, URL, or title to search.")}</Empty>}
    </AdminPage>
  );
}
