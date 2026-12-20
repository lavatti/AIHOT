import { useState } from "react";
import { useRevalidator } from "react-router";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/config";
import type { AdminConfigSnapshot, ApprovalDiffEntry, ConfigVersionRow } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { AdminPage, Badge, Button, Card, DataTable, Empty, Field, Json, KV, ReasonDialog, Time } from "../../features/admin/ui";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminConfigSnapshot>(request, "/api/admin/config");
}

export const meta: Route.MetaFunction = () => [{ title: `Config · ${SITE.name} Admin` }];

const STATUS_TONE: Record<string, "muted" | "accent" | "ok" | "warn"> = {
  draft: "muted",
  validated: "accent",
  published: "ok",
  archived: "warn",
};

export default function ConfigPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const revalidator = useRevalidator();
  const { run, pending } = useAdminAction();
  const c = loaderData;
  const reg = c.registry;

  const [draftJson, setDraftJson] = useState("");
  const [showDraftEditor, setShowDraftEditor] = useState(false);
  const [diffPreview, setDiffPreview] = useState<{
    mode: "publish" | "rollback";
    versionId: string;
    versionNum: number;
    diff: ApprovalDiffEntry[];
    warnings: string[];
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ mode: "publish" | "rollback"; versionId: string; versionNum: number } | null>(null);

  const isBusy = pending !== null;

  const openDraftEditor = () => {
    setDraftJson(JSON.stringify(reg?.activePayload ?? {}, null, 2));
    setShowDraftEditor(true);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDraftJson(text);
    setShowDraftEditor(true);
    e.target.value = "";
  };

  const handleCreateDraft = async () => {
    const res = await run(
      "POST",
      "/api/admin/config/drafts",
      showDraftEditor && draftJson.trim() ? { payloadJson: draftJson } : {},
      { success: t("已创建配置草稿", "Config draft created") },
    );
    if (res) {
      setShowDraftEditor(false);
      revalidator.revalidate();
    }
  };

  const handleValidate = async (versionId: string) => {
    const res = await run(
      "POST",
      `/api/admin/config/versions/${versionId}/validate`,
      {},
      { success: t("已完成配置校验", "Config validation completed") },
    );
    if (res) revalidator.revalidate();
  };

  const handlePreviewDiff = async (mode: "publish" | "rollback", v: Omit<ConfigVersionRow, "payload">) => {
    const res = await run<{ diff: ApprovalDiffEntry[]; impactSummary?: { warnings?: string[] } }>(
      "POST",
      `/api/admin/config/versions/${v.id}/${mode}`,
      { dry_run: true },
    );
    if (res && "diff" in res) {
      setDiffPreview({
        mode,
        versionId: v.id,
        versionNum: v.version_num,
        diff: res.diff,
        warnings: res.impactSummary?.warnings ?? [],
      });
    }
  };

  const handleConfirmL2 = async (reason: string) => {
    if (!confirmAction) return false;
    const { mode, versionId } = confirmAction;
    const res = await run(
      "POST",
      `/api/admin/config/versions/${versionId}/${mode}`,
      { reason, dry_run: false },
      { success: mode === "publish" ? t("配置版本已发布", "Config version published") : t("配置已回滚", "Config rolled back") },
    );
    if (res) {
      setConfirmAction(null);
      setDiffPreview(null);
      revalidator.revalidate();
      return true;
    }
    return false;
  };

  return (
    <AdminPage
      title={t("配置与分类注册表", "Config & Taxonomy Registry")}
      subtitle={t("管理站点参数、版本化行业分类、主题与精选阈值。", "Manage site parameters, versioned taxonomy, topics, and selection thresholds.")}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={reg?.source === "db" ? "ok" : "muted"}>
            {reg?.source === "db" ? `DB v${reg.activeVersionNum}` : t("静态回退", "Static Fallback")}
          </Badge>
          <Button tone="ghost" onClick={openDraftEditor} disabled={isBusy}>
            {t("编辑 JSON 草稿", "Edit JSON Draft")}
          </Button>
          <Button tone="primary" onClick={handleCreateDraft} busy={isBusy}>
            {t("新建草稿", "New Draft")}
          </Button>
        </div>
      }
    >
      {showDraftEditor ? (
        <Card
          title={t("草稿 JSON 编辑器", "Draft JSON Editor")}
          className="mb-6"
          right={
            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded-control border border-line px-2.5 py-1 text-ui-caption hover:bg-bg-sunk">
                {t("导入 JSON", "Import JSON")}
                <input type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />
              </label>
              <Button tone="ghost" onClick={() => setShowDraftEditor(false)}>
                {t("取消", "Cancel")}
              </Button>
              <Button tone="primary" onClick={handleCreateDraft} busy={isBusy}>
                {t("保存草稿", "Save Draft")}
              </Button>
            </div>
          }
        >
          <Field label={t("配置载荷 (categories, tags, selection, topics)", "Config Payload (categories, tags, selection, topics)")}>
            <textarea
              className="h-64 w-full rounded-control border border-line bg-bg-base p-3 font-mono text-ui-caption text-ink-1 focus:border-accent focus:outline-none"
              value={draftJson}
              onChange={(e) => setDraftJson(e.target.value)}
            />
          </Field>
        </Card>
      ) : null}

      {diffPreview ? (
        <Card
          title={
            diffPreview.mode === "publish"
              ? `${t("发布变更预览", "Publish Diff Preview")} · v${diffPreview.versionNum}`
              : `${t("回滚变更预览", "Rollback Diff Preview")} · v${diffPreview.versionNum}`
          }
          className="mb-6"
          right={
            <div className="flex items-center gap-2">
              <Button tone="ghost" onClick={() => setDiffPreview(null)}>
                {t("关闭", "Close")}
              </Button>
              <Button
                tone="primary"
                onClick={() => setConfirmAction({ mode: diffPreview.mode, versionId: diffPreview.versionId, versionNum: diffPreview.versionNum })}
                disabled={isBusy}
              >
                {diffPreview.mode === "publish" ? t("确认发布", "Confirm Publish") : t("确认回滚", "Confirm Rollback")}
              </Button>
            </div>
          }
        >
          {diffPreview.warnings.length > 0 ? (
            <div className="mb-3 rounded-control border border-amber/40 bg-amber/10 p-3 text-ui-caption text-amber">
              {diffPreview.warnings.map((w, i) => <div key={i}>{w}</div>)}
            </div>
          ) : null}
          <Json value={diffPreview.diff} />
        </Card>
      ) : null}

      {reg ? (
        <Card
          title={t("版本历史", "Version History")}
          className="mb-6"
          pad={false}
          right={
            reg.activeVersionId ? (
              <a
                href={`/api/admin/config/versions/${reg.activeVersionId}/export`}
                className="rounded-control border border-line px-2.5 py-1 text-ui-caption text-ink-2 hover:bg-bg-sunk"
              >
                {t("导出当前 JSON", "Export Active JSON")}
              </a>
            ) : null
          }
        >
          {reg.versions.length === 0 ? (
            <Empty>
              {t("当前使用静态 industry/* 回退配置；点击“新建草稿”即可创建首个数据库版本。", "Currently using static industry/* fallback; click 'New Draft' to create the first DB version.")}
            </Empty>
          ) : (
            <DataTable
              rows={reg.versions}
              rowKey={(v) => v.id}
              columns={[
                {
                  key: "v",
                  label: t("版本", "Version"),
                  render: (v) => (
                    <div className="flex items-center gap-2 font-mono text-ui-caption">
                      <span>v{v.version_num}</span>
                      {v.id === reg.activeVersionId ? <Badge tone="ok">{t("生效中", "Active")}</Badge> : null}
                    </div>
                  ),
                },
                {
                  key: "s",
                  label: t("状态", "Status"),
                  render: (v) => <Badge tone={STATUS_TONE[v.status] ?? "muted"}>{v.status}</Badge>,
                },
                {
                  key: "val",
                  label: t("校验", "Validation"),
                  render: (v) => {
                    const rep = v.validation_report;
                    if (!rep) return <span className="text-ink-4">—</span>;
                    return rep.valid
                      ? <span className="text-ui-caption text-ok">{t("通过", "Valid")}</span>
                      : <span className="text-ui-caption text-hot">{rep.errors.join("; ")}</span>;
                  },
                },
                { key: "by", label: t("创建者", "Created By"), render: (v) => <span className="text-ui-caption">{v.created_by}</span> },
                { key: "at", label: t("创建时间", "Created"), render: (v) => <Time at={v.created_at} /> },
                {
                  key: "act",
                  label: t("操作", "Actions"),
                  render: (v) => (
                    <div className="flex flex-wrap gap-1.5">
                      {(v.status === "draft" || v.status === "validated") ? (
                        <Button tone="ghost" size="sm" onClick={() => handleValidate(v.id)} disabled={isBusy}>
                          {t("校验", "Validate")}
                        </Button>
                      ) : null}
                      {v.status === "validated" ? (
                        <Button tone="primary" size="sm" onClick={() => handlePreviewDiff("publish", v)} disabled={isBusy}>
                          {t("预览并发布", "Preview & Publish")}
                        </Button>
                      ) : null}
                      {v.status === "published" && v.id !== reg.activeVersionId ? (
                        <Button tone="ghost" size="sm" onClick={() => handlePreviewDiff("rollback", v)} disabled={isBusy}>
                          {t("回滚", "Rollback")}
                        </Button>
                      ) : null}
                      <a
                        href={`/api/admin/config/versions/${v.id}/export`}
                        className="inline-flex items-center rounded-control border border-line px-2 py-1 text-ui-caption text-ink-2 hover:bg-bg-sunk"
                      >
                        JSON
                      </a>
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Card>
      ) : null}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card title={t("站点参数", "Site Settings")}>
          <KV
            items={[
              [t("站点名称", "Name"), c.site.name],
              [t("主题", "Subject"), c.site.subject],
              [t("时区", "Timezone"), c.site.timezone],
              [t("接口版本", "Interface Version"), c.site.interfaceVersion],
              ["Admin MCP", c.site.adminMcpEnabled ? "Enabled" : "Disabled"],
              ["Audit Hash Chain", c.site.auditHashChainEnabled ? "Enabled" : "Disabled"],
            ]}
          />
        </Card>
        <Card title={t("精选阈值", "Selection Thresholds")}>
          <KV
            items={[
              ...Object.entries(c.selection.thresholds).map(([k, v]): [string, number] => [`Tier ${k}`, v]),
              ["Understand Floor", c.selection.understandFloor],
              ["Browse Floor", c.selection.browseFloor],
            ]}
          />
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("分类", "Categories")} pad={false}>
          <DataTable
            minWidth={false}
            rows={c.categories}
            rowKey={(r) => r.key}
            columns={[
              { key: "k", label: "Key", render: (r) => <span className="font-mono text-ui-caption">{r.key}</span> },
              { key: "l", label: t("名称", "Label"), render: (r) => r.label },
            ]}
          />
        </Card>
        <Card title={t("主题", "Topics")} pad={false}>
          <DataTable
            minWidth={false}
            rows={c.topics}
            rowKey={(r) => r.slug}
            columns={[
              { key: "s", label: "Slug", render: (r) => <span className="font-mono text-ui-caption">{r.slug}</span> },
              { key: "n", label: t("名称", "Name"), render: (r) => r.name },
              { key: "g", label: t("分组", "Group"), render: (r) => r.group },
            ]}
          />
        </Card>
      </div>

      <ReasonDialog
        open={confirmAction !== null}
        title={confirmAction?.mode === "publish" ? `${t("确认发布配置", "Confirm Publish")} v${confirmAction.versionNum}` : `${t("确认回滚到", "Confirm Rollback to")} v${confirmAction?.versionNum ?? ""}`}
        description={t("此操作将切换线上生效的分类与阈值配置并通知所有节点刷新缓存。", "This will switch the active taxonomy/selection config and notify all nodes to invalidate caches.")}
        confirmLabel={confirmAction?.mode === "publish" ? t("发布", "Publish") : t("回滚", "Rollback")}
        busy={isBusy}
        onClose={() => setConfirmAction(null)}
        onSubmit={handleConfirmL2}
      />
    </AdminPage>
  );
}
