import { SITE } from "@aihot/site";
import { useRef, useState } from "react";
import { useT } from "../../lib/i18n";
import type { Route } from "./+types/selectbench";
import type { AdminSelectBenchRuns } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num, pct } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, Empty, ReasonDialog } from "../../features/admin/ui";
import { toast } from "../../features/admin/toast";
import { Link } from "../../lib/link";


export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminSelectBenchRuns>(request, "/api/admin/selectbench");
}

export const meta: Route.MetaFunction = () => [{ title: `SelectBench · ${SITE.name} Admin` }];

export default function SelectBench({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { run, pending } = useAdminAction();
  const file = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<{ label: string; report: unknown } | null>(null);
  return (
    <AdminPage
      title="SelectBench"
      subtitle={t("精选判断的模型对比：同一批人工金标样本，逐条比较各模型的入选决定。运行由 scripts/eval-selection.ts 产生并自动导入；也可以上传报告文件。", "Model comparison for selection judgment: compare each model's pick decisions on the same gold-standard set. Runs are generated and imported by scripts/eval-selection.ts, or you can upload a report file.")}
      actions={
        <>
          <input
            ref={file}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const report = JSON.parse(await f.text());
                setPendingImport({ label: f.name.replace(/\.json$/, ""), report });
              } catch {
                toast(t("文件不是合法的报告 JSON", "File is not a valid report JSON"), "error");
              }
            }}
          />
          <Button busy={pending === "import"} onClick={() => file.current?.click()}>{t("导入报告", "Import report")}</Button>
          <ReasonDialog
            open={pendingImport !== null}
            title={t("导入 SelectBench 报告", "Import SelectBench report")}
            description={pendingImport ? <span className="font-mono text-ui-caption">{pendingImport.label}</span> : undefined}
            confirmLabel={t("导入", "Import")}
            busy={pending === "import"}
            onClose={() => setPendingImport(null)}
            onSubmit={async (reason) => {
              if (!pendingImport) return false;
              const r = await run("POST", "/api/admin/selectbench/import", { ...pendingImport, reason }, { label: "import", success: t("已导入", "Imported") });
              return r !== null;
            }}
          />
        </>
      }
    >
      {loaderData.runs.length ? (
        <div className="space-y-4">
          {loaderData.runs.map((r) => {
            const best = [...r.models].sort((a, b) => (r.summary[b]?.f1 ?? 0) - (r.summary[a]?.f1 ?? 0))[0];
            return (
              <Card
                key={r.id}
                title={<Link to={`/admin/selectbench/${r.id}`} className="hover:text-accent">{r.label}</Link>}
                right={<span>{bj(r.created_at, true)} · {r.split ?? "—"} · {t("{n} 条", "{n} items", { n: num(r.sample_size) })} · {r.prompt_version ?? t("提示版本未记录", "Prompt version not recorded")}</span>}
                pad={false}
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-ui-label">
                    <thead>
                      <tr className="border-b border-line text-left text-ui-caption text-ink-3">
                        {[t("模型", "Model"), t("有效输出准确率", "Valid accuracy"), t("覆盖率", "Coverage"), t("完整准确率", "Full accuracy"), t("精确率", "Precision"), t("召回率", "Recall"), "F1", t("入选比例", "Selected rate"), t("金标入选", "Gold selected"), t("失败", "Errors"), t("平均耗时", "Avg latency"), t("输入/输出 tokens", "In/Out tokens")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {r.models.map((m) => {
                        const s = r.summary[m] ?? {};
                        return (
                          <tr key={m} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2 font-medium text-ink">{m} {m === best && r.models.length > 1 && <Badge tone="accent">{t("有效输出 F1 最高", "Highest valid F1")}</Badge>}</td>
                            <td className="num px-3 py-2">{pct(s.accuracy)}</td>
                            <td className="num px-3 py-2">{pct(s.coverage)}</td>
                            <td className="num px-3 py-2 font-semibold text-ink">{pct(s.completeAccuracy)}</td>
                            <td className="num px-3 py-2">{pct(s.precision)}</td>
                            <td className="num px-3 py-2">{pct(s.recall)}</td>
                            <td className="num px-3 py-2 font-semibold text-ink">{pct(s.f1)}</td>
                            <td className="num px-3 py-2">{pct(s.selectedRate)}</td>
                            <td className="num px-3 py-2">{pct(s.goldSelectRate)}</td>
                            <td className="num px-3 py-2">{s.errors ? <span className="text-hot">{s.errors}</span> : 0}</td>
                            <td className="num px-3 py-2">{s.avgLatencyMs ? `${(s.avgLatencyMs / 1000).toFixed(1)}s` : "—"}</td>
                            <td className="num px-3 py-2 text-ink-3">{num(s.tokensIn)} / {num(s.tokensOut)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-line px-4 py-2 text-ui-caption-lg text-ink-3">
                  <span>{r.cases ? t("{n} 条逐条结果", "{n} item results", { n: num(r.cases) }) : t("只有汇总", "Summary only")}</span>
                  {r.cases > 0 && <Link className="text-accent" to={`/admin/selectbench/${r.id}`}>{t("逐条浏览", "Browse items")}</Link>}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card><Empty>{t("还没有对比运行。运行 scripts/eval-selection.ts 后会自动出现在这里。", "No benchmark runs yet. Run scripts/eval-selection.ts and they will appear here automatically.")}</Empty></Card>
      )}
    </AdminPage>
  );
}
