import { SITE } from "@aihot/site";
import { useState } from "react";
import { Form, useRevalidator, useSearchParams } from "react-router";
import type { Route } from "./+types/sources";
import type { AdminSources } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { num } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, ButtonLink, Card, DataTable, Dot, FilterChips, healthTone, Input, Pager, Select, Stat, Time } from "../../features/admin/ui";
import { Link, useNavigate } from "../../lib/link";
import { useT } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale";



export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return adminGet<AdminSources>(request, `/api/admin/sources${url.search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `Sources · ${SITE.name} Admin` }];

export default function Sources({ loaderData }: Route.ComponentProps) {
  const { rows, totals, page, useLabels } = loaderData;
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const { run, pending } = useAdminAction();
  const t = useT();
  const isRu = useUiLocale() === "ru";
  const [showImport, setShowImport] = useState(false);
  const [importFormat, setImportFormat] = useState<"csv" | "opml" | "json">("csv");
  const [importContent, setImportContent] = useState("");
  const [importResult, setImportResult] = useState<{
    dryRun: boolean;
    total: number;
    created: number;
    ready: number;
    skippedDuplicate: number;
    invalid: number;
    rows?: Array<{ line: number; name: string; url: string; status: string; reason?: string }>;
  } | null>(null);
  const { HEALTH_LABEL, KIND_LABEL, MODE_LABEL, SELECTION_CLASS_NAME } = adminLabels(t);
  const pick = (param: string, value: string) => {
    const next = new URLSearchParams(sp);
    if (value) next.set(param, value);
    else next.delete(param);
    next.delete("page");
    navigate(`?${next}`, { preventScrollReset: true });
  };
  return (
    <AdminPage
      title={t("信源", "Sources")}
      subtitle={t("列表按健康度排序：失败的在最前。点进详情可以预览抓取、手动采集、调整频率与参与方式。", "Sorted by health (failing first). Open a source to preview fetches, collect manually, or adjust intervals.")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setShowImport((v) => !v)}>{t("批量导入", "Bulk Import")}</Button>
          <ButtonLink to="/admin/sources/new" tone="primary">{t("新建信源", "New Source")}</ButtonLink>
        </div>
      }
    >
      {showImport && (
        <Card title={t("批量导入信源 (CSV / OPML / JSON)", "Bulk Source Import (CSV / OPML / JSON)")} className="mb-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Select aria-label="Import format" className="!w-auto" value={importFormat} onChange={(e) => setImportFormat(e.target.value as "csv" | "opml" | "json")}>
                <option value="csv">CSV</option>
                <option value="opml">OPML</option>
                <option value="json">JSON</option>
              </Select>
              <span className="text-ui-caption text-ink-3">
                {t("CSV 字段示例：name,url,country_code,industry_slug,tier,participation_mode", "CSV columns: name,url,country_code,industry_slug,tier,participation_mode")}
              </span>
            </div>
            <textarea
              aria-label={t("批量导入信源 (CSV / OPML / JSON)", "Bulk Source Import (CSV / OPML / JSON)")}
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
              rows={5}
              placeholder={importFormat === "csv" ? "name,url,country_code,industry_slug,tier,participation_mode\nCAPMAS Egypt,https://www.capmas.gov.eg/rss.xml,EG,finance,T2,editorial" : ""}
              className="w-full rounded-control border border-line bg-surface p-2.5 font-mono text-ui-caption text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={!importContent.trim()}
                busy={pending === "import-dry"}
                onClick={async () => {
                  const res = await run<typeof importResult>("POST", "/api/admin/sources/import", {
                    format: importFormat,
                    content: importContent,
                    dryRun: true,
                  }, { label: "import-dry" });
                  if (res) setImportResult(res);
                }}
              >
                {t("预览检查", "Dry Run Preview")}
              </Button>
              <Button
                size="sm"
                tone="primary"
                disabled={!importContent.trim()}
                busy={pending === "import-run"}
                onClick={async () => {
                  const res = await run<typeof importResult>("POST", "/api/admin/sources/import", {
                    format: importFormat,
                    content: importContent,
                    dryRun: false,
                    reason: `Bulk import (${importFormat})`,
                  }, { label: "import-run", success: t("批量导入完成", "Bulk import completed") });
                  if (res) {
                    setImportResult(res);
                    revalidator.revalidate();
                  }
                }}
              >
                {t("确认导入", "Import Sources")}
              </Button>
              {importResult && (
                <span className="text-ui-caption text-ink-2">
                  {importResult.dryRun
                    ? `Preview: ${importResult.ready} ready · ${importResult.skippedDuplicate} duplicates · ${importResult.invalid} invalid`
                    : `Created: ${importResult.created} · ${importResult.skippedDuplicate} duplicates · ${importResult.invalid} invalid`}
                </span>
              )}
            </div>
            {importResult?.rows && importResult.rows.some((r) => r.status === "invalid" || r.status === "skipped_duplicate") && (
              <div className="max-h-48 overflow-auto rounded-control border border-line bg-bg p-2.5 text-ui-caption">
                {importResult.rows
                  .filter((r) => r.status === "invalid" || r.status === "skipped_duplicate")
                  .slice(0, 25)
                  .map((r, idx) => (
                    <div key={`${r.line}-${idx}`} className="flex flex-wrap gap-x-2 border-b border-line-soft py-1 last:border-0">
                      <span className="font-mono text-ink-4">L{r.line}</span>
                      <span className="font-medium text-ink">{r.name}</span>
                      <span className={r.status === "invalid" ? "text-hot" : "text-ink-3"}>{r.reason ?? r.status}</span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </Card>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("全部", "Total")} value={num(totals.total)} />
        <Stat label={t("启用", "Enabled")} value={num(totals.enabled)} />
        <Stat label={t("失败", "Failing")} value={num(totals.failing)} tone={totals.failing ? "bad" : "ok"} />
        <Stat label={t("不稳定", "Degraded")} value={num(totals.degraded)} tone={totals.degraded ? "warn" : undefined} />
      </div>
      <Card pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <Form method="get" className="flex w-full min-w-[220px] flex-1 gap-2 sm:max-w-md" preventScrollReset>
              {["kind", "health", "mode", "use"].map((k) => sp.get(k) && <input key={k} type="hidden" name={k} value={sp.get(k)!} />)}
              <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder={t("名称、ID 或地址", "Name, ID, or URL")} aria-label={t("搜索信源", "Search sources")} />
            </Form>
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label={t("类型", "Kind")} className="!w-auto" value={sp.get("kind") ?? ""} onChange={(e) => pick("kind", e.target.value)}>
                <option value="">{t("全部类型", "All kinds")}</option>
                {Object.entries(KIND_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
              {Object.keys(useLabels).length > 0 && (
                <Select aria-label={t("用途", "Use")} className="!w-auto" value={sp.get("use") ?? ""} onChange={(e) => pick("use", e.target.value)}>
                  <option value="">{t("全部用途", "All uses")}</option>
                  {Object.entries(useLabels).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </Select>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line-soft pt-2.5">
            <FilterChips param="health" options={[
              { value: "", label: isRu ? "Все" : t("全部", "All") },
              { value: "ok", label: isRu ? "Норма" : t("正常", "Healthy") },
              { value: "unknown", label: isRu ? "Не проверено" : t("未检查", "Unchecked") },
              { value: "failing", label: isRu ? "Не работает" : t("失败", "Failing") },
              { value: "degraded", label: isRu ? "Сбои" : t("不稳定", "Degraded") },
              { value: "paused", label: isRu ? "Пауза" : t("暂停", "Paused") },
            ]} />
          </div>
        </div>
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/admin/sources/${encodeURIComponent(r.id)}`)}
          columns={[
            {
              key: "name",
              label: t("信源", "Source"),
              render: (r) => (
                <div className="min-w-[220px]">
                  <Link to={`/admin/sources/${encodeURIComponent(r.id)}`} className="font-medium text-ink hover:text-accent" onClick={(e) => e.stopPropagation()}>
                    {r.name}
                  </Link>
                  <div className="font-mono text-ui-caption-md text-ink-4">{r.id}</div>
                  {r.health === "failing" && r.last_error && <div className="mt-1 line-clamp-1 text-ui-caption text-hot">{r.last_error}</div>}
                </div>
              ),
            },
            { key: "kind", label: t("类型", "Type"), render: (r) => <Badge>{KIND_LABEL[r.kind] ?? r.kind}</Badge> },
            {
              key: "mode",
              label: t("参与", "Participation"),
              render: (r) => (
                <div className="flex flex-wrap gap-1">
                  <Badge tone={r.participation_mode === "editorial" ? "accent" : "muted"}>{MODE_LABEL[r.participation_mode] ?? r.participation_mode}</Badge>
                  {r.uses.map((u) => <Badge key={u} tone="info">{useLabels[u] ?? u}</Badge>)}
                  <Badge tone="info">{r.tier.replace("_", ".")}</Badge>
                  {r.selection_class && <Badge tone="muted">{SELECTION_CLASS_NAME[r.selection_class] ?? r.selection_class}</Badge>}
                  {r.first_party && <Badge tone="ok">{t("一手", "Official")}</Badge>}
                </div>
              ),
            },
            {
              key: "health",
              label: t("健康", "Health"),
              render: (r) => (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Dot tone={r.enabled ? healthTone(r.health) : "muted"} />
                  {r.enabled ? HEALTH_LABEL[r.health] ?? r.health : t("已暂停", "Paused")}
                  {r.fail_count > 0 && <span className="num text-ui-caption-md text-ink-4">×{r.fail_count}</span>}
                </span>
              ),
            },
            { key: "ok", label: t("上次成功", "Last OK"), render: (r) => <Time at={r.last_ok_at} /> },
            { key: "interval", label: t("频率", "Interval"), align: "right", render: (r) => `${r.interval_minutes} ${t("分", "m")}` },
            { key: "items", label: t("7 天条目", "7d Items"), align: "right", render: (r) => num(r.items_7d) },
            { key: "sel", label: t("30 天精选", "30d Picks"), align: "right", render: (r) => num(r.selected_30d) },
          ]}
        />
      </Card>
      <Pager page={page} hasMore={rows.length === 100} />
    </AdminPage>
  );
}
