import { useState } from "react";
import { useRevalidator } from "react-router";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/research-reports";
import type { AdminResearchReportRow, AdminResearchReportsOverview } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Empty, ReasonDialog, Time } from "../../features/admin/ui";
import { Link } from "../../lib/link";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminResearchReportsOverview>(request, "/api/admin/research-reports");
}

export const meta: Route.MetaFunction = () => [{ title: `Research Reports · ${SITE.name} Admin` }];

function statusTone(status: string): "ok" | "warn" | "muted" {
  if (status === "published") return "ok";
  if (status === "draft") return "warn";
  return "muted";
}

function ReportActions({ report }: { report: AdminResearchReportRow }) {
  const { run, pending } = useAdminAction();
  const revalidator = useRevalidator();
  const t = useT();
  const [confirmKind, setConfirmKind] = useState<"publish" | "archive" | null>(null);

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {report.status !== "published" && (
        <Button size="sm" busy={pending === `publish-${report.id}`} onClick={() => setConfirmKind("publish")}>
          {t("发布", "Publish")}
        </Button>
      )}
      {report.status !== "archived" && (
        <Button size="sm" tone="ghost" busy={pending === `archive-${report.id}`} onClick={() => setConfirmKind("archive")}>
          {t("归档", "Archive")}
        </Button>
      )}
      <ReasonDialog
        open={confirmKind !== null}
        title={confirmKind === "publish" ? t("发布研报", "Publish research report") : t("归档研报", "Archive research report")}
        confirmLabel={confirmKind === "publish" ? t("发布", "Publish") : t("归档", "Archive")}
        onClose={() => setConfirmKind(null)}
        onSubmit={async (reason) => {
          const action = confirmKind;
          setConfirmKind(null);
          if (!action) return;
          const res = await run(
            "POST",
            `/api/admin/research-reports/${report.id}/${action}`,
            { reason },
            {
              label: `${action}-${report.id}`,
              success: action === "publish" ? t("研报已发布", "Research report published") : t("研报已归档", "Research report archived"),
            },
          );
          if (res !== null) revalidator.revalidate();
        }}
      />
    </div>
  );
}

export default function AdminResearchReportsPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { run, pending } = useAdminAction();
  const revalidator = useRevalidator();
  const { reports } = loaderData;

  const generateDraft = async () => {
    const res = await run(
      "POST",
      "/api/admin/research-reports/generate",
      { reportKind: "weekly" },
      {
        label: "generate-report",
        success: t("研报草稿已生成", "Research report draft generated"),
      },
    );
    if (res !== null) revalidator.revalidate();
  };

  return (
    <AdminPage
      title={t("深度研报", "Research Reports")}
      subtitle={t("生成基于核验引文的周度研报草稿，审核后公开发布", "Generate evidence-backed research report drafts and publish after review")}
      actions={
        <Button busy={pending === "generate-report"} onClick={generateDraft}>
          {t("生成本周研报草稿", "Generate Weekly Draft")}
        </Button>
      }
    >
      <Card
        title={t("研报列表", "Reports")}
        pad={false}
      >
        {reports.length === 0 ? (
          <Empty>{t("暂无研报", "No research reports yet")}</Empty>
        ) : (
          <DataTable<AdminResearchReportRow>
            rows={reports}
            rowKey={(r) => String(r.id)}
            minWidth={false}
            columns={[
              {
                key: "title",
                label: t("标题与周期", "Title & Period"),
                render: (r) => (
                  <div>
                    <div className="font-medium text-ink">{r.title_en}</div>
                    <div className="font-mono text-ui-caption text-ink-3">
                      {r.period_start} – {r.period_end} · {r.slug}
                    </div>
                  </div>
                ),
              },
              {
                key: "status",
                label: t("状态", "Status"),
                render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
              },
              {
                key: "citations",
                label: t("引文 / 模式", "Citations / Mode"),
                render: (r) => (
                  <div className="text-ui-caption text-ink-2">
                    <span className="font-mono">{num(r.citation_count)}</span> · {r.generation_mode}
                  </div>
                ),
              },
              {
                key: "updated",
                label: t("更新时间", "Updated"),
                render: (r) => (
                  <div className="text-ui-caption text-ink-3">
                    <Time at={r.published_at ?? r.updated_at} />
                  </div>
                ),
              },
              {
                key: "actions",
                label: t("操作", "Actions"),
                align: "right",
                render: (r) => (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {r.status === "published" && (
                      <Link to={`/reports/${r.slug}`} className="text-ui-caption text-accent hover:underline">
                        {t("查看", "View")}
                      </Link>
                    )}
                    <ReportActions report={r} />
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>
    </AdminPage>
  );
}
