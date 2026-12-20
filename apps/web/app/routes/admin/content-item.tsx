import { SITE } from "@aihot/site";
import { useState, type ReactNode } from "react";
import { CATEGORY_KEYS, categoryLabelUi } from "@aihot/contracts/taxonomy";
import { RU_TAXONOMY } from "@aihot/contracts/locales/ru-taxonomy";
import { useT } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale";
import type { Route } from "./+types/content-item";
import type { AdminContentChain, AdminPresentationRefresh } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, money } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, Empty, Field, Input, Json, KV, ReasonDialog, Select, Textarea } from "../../features/admin/ui";
import { Link } from "../../lib/link";


export async function loader({ request, params }: Route.LoaderArgs) {
  return adminGet<AdminContentChain>(request, `/api/admin/content/${encodeURIComponent(params.id)}`);
}

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.publication?.title ?? loaderData?.article.title ?? "Content"} · ${SITE.name} Admin` }];

function Step({ title, meta, children, tone = "accent", last }: { title: ReactNode; meta?: ReactNode; children: ReactNode; tone?: "accent" | "muted" | "bad"; last?: boolean }) {
  const dot = tone === "bad" ? "bg-hot" : tone === "muted" ? "bg-ink-4" : "bg-accent";
  return (
    <li className="relative pl-7">
      {!last && <span className="absolute left-[7px] top-4 h-full w-px bg-line-strong" aria-hidden />}
      <span className={`absolute left-[3px] top-[7px] size-[9px] rounded-full ring-4 ring-bg ${dot}`} aria-hidden />
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-ui-label-lg font-semibold text-ink">{title}</h3>
        {meta && <div className="text-ui-caption text-ink-4">{meta}</div>}
      </div>
      <div className="mt-2 pb-6 text-ui-label text-ink-2">{children}</div>
    </li>
  );
}

type Dialog = null | "visibility" | "seo" | "override" | "analyze" | "extract" | "presentation" | "group" | "detach" | "merge";

export default function ContentItem({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const { KIND_LABEL, MODE_LABEL, VISIBILITY_LABEL } = adminLabels(t);
  const uiLocale = useUiLocale();
  const c = loaderData;
  const a = c.article;
  const p = c.publication;
  const { run, pending } = useAdminAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [presentation, setPresentation] = useState<AdminPresentationRefresh | null>(null);
  const [visibility, setVisibility] = useState<string>(p?.visibility ?? "public");
  const [fields, setFields] = useState({ title: "", summary: "", reason: "", category: "", tags: "", scoreMode: "", score: "", selected: "", silent: "" });
  const [mergeInto, setMergeInto] = useState("");
  const version = c.override?.version ?? 0;
  const base = `/api/admin/content/${encodeURIComponent(a.id)}`;
  const story = c.membership[0];
  const title = p?.title ?? a.title;

  const openOverride = () => {
    const f = (c.override?.fields ?? {}) as Record<string, unknown>;
    setFields({
      title: String(f.title ?? ""),
      summary: String(f.summary ?? ""),
      reason: String(f.reason ?? ""),
      category: String(f.category ?? ""),
      tags: Array.isArray(f.tags) ? (f.tags as string[]).join(", ") : "",
      scoreMode: f.score === null ? "none" : typeof f.score === "number" ? "value" : "",
      score: typeof f.score === "number" ? String(f.score) : "",
      selected: f.selected === undefined ? "" : String(f.selected),
      silent: f.silent === undefined ? "" : String(f.silent),
    });
    setDialog("override");
  };

  return (
    <AdminPage
      title={<span className="line-clamp-2">{title}</span>}
      subtitle={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-ui-caption">{a.id}</span>
          <span>·</span>
          <Link className="hover:text-accent" to={`/admin/sources/${encodeURIComponent(a.source_id)}`}>{a.source_name}</Link>
          <span>·</span>
          <a className="max-w-[420px] truncate hover:text-accent" href={a.url} target="_blank" rel="noreferrer">{a.url}</a>
          {p?.visibility !== "withdrawn" && p && (
            <>
              <span>·</span>
              <a className="text-accent" href={`/items/${a.id}`} target="_blank" rel="noreferrer">{t("公开页", "Public page")}</a>
            </>
          )}
        </span>
      }
      actions={
        <>
          <Button onClick={() => setDialog("visibility")}>{t("公开范围", "Visibility")}</Button>
          {p && <Button onClick={() => setDialog("seo")}>{p.indexable ? t("取消收录", "Exclude from search") : t("标记收录", "Include in search")}</Button>}
          <Button onClick={openOverride}>{t("人工修正", "Manual override")}</Button>
          <Button onClick={() => { setPresentation(null); setDialog("presentation"); }}>{t("刷新正文展示", "Refresh presentation")}</Button>
          <Button onClick={() => setDialog("analyze")}>{t("重新评估", "Re-evaluate")}</Button>
        </>
      }
    >
      <div className="mb-5 flex flex-wrap gap-1.5">
        {p ? <Badge tone={p.visibility === "public" ? "ok" : "warn"}>{VISIBILITY_LABEL[p.visibility] ?? p.visibility}</Badge> : <Badge>{t("未公开", "Unpublished")}</Badge>}
        {p?.selected && <Badge tone="accent">{t("精选", "Top Pick")}</Badge>}
        {p?.eligible === false && <Badge>{t("不进公开面", "Not public-eligible")}</Badge>}
        {a.backfill && <Badge tone="warn">{t("历史回灌", "Backfill")}</Badge>}
        <Badge>{t("处理 {state}", "Processing {state}", { state: a.processing_state })}</Badge>
        {c.override && <Badge tone="info" title={c.override.reason ?? undefined}>{t("有人工设置 v{v}", "Manual override v{v}", { v: c.override.version })}</Badge>}
      </div>
      {a.processing_error && <div className="mb-5 rounded-card bg-hot-soft px-4 py-3 text-ui-label text-hot ring-1 ring-hot/20">{a.processing_error}</div>}

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Card title={t("处理链路", "Processing pipeline")}>
          <ol className="pt-1">
            <Step title={t("信源", "Source")} meta={`${KIND_LABEL[a.source_kind] ?? a.source_kind} · ${String(a.tier).replace("_", ".")} · ${MODE_LABEL[a.participation_mode] ?? a.participation_mode}`}>
              <Link className="text-ink hover:text-accent" to={`/admin/sources/${encodeURIComponent(a.source_id)}`}>{a.source_name}</Link>
              <span className="text-ink-4"> · {t("站内全文", "Site full text")} {a.site_fulltext ? t("允许", "Allowed") : t("不允许", "Disallowed")} · {t("对外全文", "API full text")} {a.syndicate_fulltext ? t("允许", "Allowed") : t("不允许", "Disallowed")}</span>
            </Step>
            <Step title={t("发现", "Discovered")} meta={t("{n} 次", "{n} times", { n: c.discoveries.length })}>
              <ul className="space-y-1">
                {c.discoveries.map((d, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="num text-ink-4">{bj(d.discovered_at, true)}</span>
                    <span>{d.via}</span>
                    {d.source_id !== a.source_id && (
                      <Link className="text-accent hover:underline" to={`/admin/sources/${encodeURIComponent(d.source_id)}`}>
                        {t("经 {id}", "via {id}", { id: d.source_id })}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-1.5 text-ui-caption text-ink-4">
                {t("原文时间", "Published")} {a.published_at ? bj(a.published_at, true) : t("未知", "Unknown")}{a.published_at_claim && !a.published_at ? ` (${t("声称 {time}，未采信", "Claimed {time}, unverified", { time: a.published_at_claim })})` : ""} · {t("时间轴", "Timeline")} {bj(a.timeline_at, true)}
              </div>
            </Step>
            <Step title={t("正文与修订", "Body & revisions")} meta={`${t("第 {v} 版", "Rev {v}", { v: a.revision })} · ${t("正文", "Body")} ${a.body_status} · ${t("{n} 字符", "{n} chars", { n: a.body_chars ?? 0 })}`}>
              {c.revisions.length ? (
                <ul className="space-y-1">
                  {c.revisions.map((r) => (
                    <li key={r.revision} className="flex gap-2">
                      <span className="num text-ink-4">v{r.revision}</span>
                      <span className="min-w-0 flex-1 truncate">{r.title}</span>
                      <span className="num shrink-0 text-ink-4">{bj(r.created_at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-ink-4">{t("只有初始版本", "Initial revision only")}</span>
              )}
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => setDialog("extract")}>{t("重新抽取正文", "Re-extract body")}</Button>
              </div>
            </Step>
            <Step title={t("模型判断", "Model evaluation")} meta={t("{n} 次", "{n} times", { n: c.analyses.length })} tone={c.analyses.length ? "accent" : "muted"}>
              {c.analyses.length ? (
                <div className="space-y-3">
                  {c.analyses.map((an) => (
                    <div key={an.id} className="rounded-control bg-bg-sunk/60 p-3 ring-1 ring-line">
                      <div className="flex flex-wrap items-center gap-1.5 text-ui-caption">
                        <Badge tone={an.relevance === "pass" ? "ok" : "muted"}>{an.relevance}</Badge>
                        {an.selected && <Badge tone="accent">{t("入选", "Pick")}</Badge>}
                        <Badge tone="info">{t("分数", "Score")} {an.score}</Badge>
                        {an.category && <Badge>{(CATEGORY_KEYS as readonly string[]).includes(an.category) ? categoryLabelUi(an.category as any, uiLocale, RU_TAXONOMY) : an.category}</Badge>}
                        <span className="text-ink-4">{an.model} · {an.prompt_version} · {t("输入 v{v}", "Input v{v}", { v: an.input_revision })} · {an.origin} · {bj(an.created_at)}</span>
                      </div>
                      {an.title_zh && <div className="mt-2 font-medium text-ink">{an.title_zh}</div>}
                      {an.reason_zh && <div className="mt-1 text-ui-caption-lg leading-relaxed text-ink-3">{an.reason_zh}</div>}
                      {an.receipts.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 text-ui-caption-md">
                          {an.receipts.map((r) => (
                            <span key={r.id} className="num rounded-mark bg-surface px-1.5 py-0.5 text-ink-3 ring-1 ring-line">
                              {t("回执 #{id}", "Receipt #{id}", { id: r.id })} · {r.status} · {r.model ?? r.service}{r.cost !== null ? ` · ${money(r.cost)}` : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-ink-4">{a.participation_mode === "editorial" ? t("还没有判断（等待队列或失败）", "No evaluation yet (queued or failed)") : t("氛围信源不做编辑判断", "Signal-only sources are not editorially evaluated")}</span>
              )}
            </Step>
            <Step title={t("公开", "Publication")} tone={p ? (p.visibility === "withdrawn" ? "bad" : "accent") : "muted"} meta={p ? t("更新于 {time}", "Updated {time}", { time: bj(p.updated_at, true) }) : undefined}>
              {p ? (
                <KV
                  items={[
                    [t("范围", "Visibility"), VISIBILITY_LABEL[p.visibility] ?? p.visibility],
                    [t("精选", "Top Pick"), p.selected ? `${t("是", "Yes")} · ${t("可见于 {time}", "Visible {time}", { time: p.visible_after ? bj(p.visible_after, true) : t("立即", "immediately") })}` : t("否", "No")],
                    [t("栏目", "Category"), p.category ? ((CATEGORY_KEYS as readonly string[]).includes(p.category) ? categoryLabelUi(p.category as any, uiLocale, RU_TAXONOMY) : p.category) : null],
                    [t("标签", "Tags"), (p.tags as string[] | null)?.join(", ")],
                    [t("摘要", "Summary"), p.summary],
                    [t("推荐理由", "Pick reason"), p.reason],
                    [
                      t("正文展示", "Body display"),
                      `${p.body_mode}${p.syndicate ? ` · ${t("对外可带全文", "Include full text in public API")}` : ""}${
                        p.indexable ? (p.seo_indexed_at ? ` · ${t("可收录（手动标记）", "Indexable (manual)")}` : ` · ${t("可收录（精选自动）", "Indexable (auto pick)")}`) : p.seo_excluded_at ? ` · ${t("不收录（手动排除）", "Noindex (manual)")}` : ` · ${t("不收录", "Noindex")}`
                      }`,
                    ],
                  ]}
                />
              ) : (
                <span className="text-ink-4">{t("没有公开投影（未通过相关性或仍在处理）", "No public projection (did not pass relevance or still processing)")}</span>
              )}
              {c.override && (
                <div className="mt-3 rounded-control bg-accent-softer p-3 ring-1 ring-accent/15">
                  <div className="text-ui-caption text-ink-3">{t("人工设置 v{v}", "Manual override v{v}", { v: c.override.version })} · {c.override.updated_by} · {bj(c.override.updated_at, true)}{c.override.reason ? ` · ${c.override.reason}` : ""}</div>
                  <Json value={{ visibility: c.override.visibility, ...c.override.fields }} label={t("覆盖字段", "Overridden fields")} collapsed={false} />
                </div>
              )}
            </Step>
            <Step title={t("精选同步流水", "Picks sync ledger")} meta={t("{n} 条", "{n} items", { n: c.ledger.length })} tone={c.ledger.length ? "accent" : "muted"}>
              {c.ledger.length ? (
                <ul className="space-y-1">
                  {c.ledger.map((l) => (
                    <li key={l.seq} className="flex gap-2">
                      <span className="num text-ink-4">#{l.seq}</span>
                      <Badge tone={l.op === "remove" ? "warn" : "ok"}>{l.op}</Badge>
                      <span className="num text-ink-4">{t("写入 {time}", "Written {time}", { time: bj(l.changed_at) })}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-ink-4">{t("没有进入过精选同步流", "Never entered the picks sync stream")}</span>
              )}
            </Step>
            <Step title={t("事件归组", "Story grouping")} tone={story ? "accent" : "muted"} meta={a.grouped_at ? t("归组于 {time}", "Grouped {time}", { time: bj(a.grouped_at, true) }) : t("未归组", "Ungrouped")}>
              {c.membership.map((m) => (
                <div key={m.fact_id} className="mb-2">
                  <div>
                    {t("事实", "Fact")} <span className="font-mono text-ui-caption">#{m.fact_id}</span> {m.fact_title} <Badge>{m.role}</Badge> {m.manual && <Badge tone="info">{t("人工", "Manual")}</Badge>}
                  </div>
                  {m.story_public_id && (
                    <div className="mt-0.5">
                      {t("事件", "Story")} <a className="text-accent" href={`/story/${m.story_public_id}`} target="_blank" rel="noreferrer">{m.story_title}</a> <span className="font-mono text-ui-caption text-ink-4">#{m.story_id}</span>
                    </div>
                  )}
                </div>
              ))}
              {c.decisions.length > 0 && (
                <ul className="mt-2 space-y-1 text-ui-caption-lg">
                  {c.decisions.map((d, i) => (
                    <li key={i} className="flex flex-wrap gap-2">
                      <span className="num text-ink-4">{bj(d.created_at)}</span>
                      <Badge>{d.verdict}</Badge>
                      {d.fact_id && <span>{t("事实 #{id}", "Fact #{id}", { id: d.fact_id })}</span>}
                      {d.receipt_id && <span className="text-ink-4">{t("回执 #{id}", "Receipt #{id}", { id: d.receipt_id })}</span>}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setDialog("group")}>{t("重新归组", "Regroup")}</Button>
                {c.membership.length > 0 && <Button size="sm" onClick={() => setDialog("detach")}>{t("移出事件", "Detach from story")}</Button>}
                {story?.story_id && <Button size="sm" onClick={() => setDialog("merge")}>{t("把这个事件并入…", "Merge story into…")}</Button>}
              </div>
            </Step>
            <Step title={t("投递", "Deliveries")} last meta={t("{n} 条", "{n} items", { n: c.deliveries.length })} tone={c.deliveries.some((d) => d.status === "unknown") ? "bad" : c.deliveries.length ? "accent" : "muted"}>
              {c.deliveries.length ? (
                <ul className="space-y-1">
                  {c.deliveries.map((d, i) => (
                    <li key={i} className="flex flex-wrap gap-2">
                      <span>{d.target_key}</span>
                      <Badge tone={d.status === "sent" ? "ok" : d.status === "unknown" ? "bad" : "muted"}>{d.status}</Badge>
                      <span className="num text-ink-4">{bj(d.created_at)}{d.sent_at ? ` → ${bj(d.sent_at)}` : ""}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-ink-4">{t("没有推送记录", "No delivery records")}</span>
              )}
            </Step>
          </ol>
        </Card>

        <div className="min-w-0 space-y-5">
          <Card title={t("原始信息", "Original metadata")}>
            <KV
              items={[
                [t("原标题", "Original title"), a.title],
                [t("作者", "Author"), a.author],
                [t("语言", "Language"), a.language],
                [t("身份键", "Identity key"), <span className="break-all font-mono text-ui-caption-md">{a.identity_key}</span>],
              ]}
            />
          </Card>
          <Card title={t("修改记录", "Change history")}>
            {c.history.length ? (
              <ul className="space-y-3 text-ui-caption-lg">
                {c.history.map((h, i) => (
                  <li key={i}>
                    <div className="text-ink-2"><span className="font-medium">{h.action}</span> · {h.actor} · {bj(h.created_at)}</div>
                    {h.reason && <div className="text-ink-3">{h.reason}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{t("没有人工操作", "No manual actions")}</Empty>
            )}
          </Card>
        </div>
      </div>

      <ReasonDialog
        open={dialog === "seo"}
        title={p?.indexable ? t("取消搜索收录", "Exclude from search indexing") : t("标记为可收录", "Mark as indexable")}
        description={
          p?.indexable
            ? t("详情页改回 noindex 并移出站点地图；即使是精选，也不再自动收录，直到重新标记。", "Reverts the detail page to noindex and removes it from the sitemap; even Top Picks will not auto-index until marked again.")
            : t("详情页默认 noindex，精选内容自动收录。标记后（仅在公开状态下）改为 index、进入站点地图，并在下一次 IndexNow 提交。适合有独立价值、摘要与正文完整的内容。", "Detail pages default to noindex and Top Picks auto-index. Marking sets index (when public), adds to sitemap, and submits to IndexNow.")
        }
        confirmLabel={p?.indexable ? t("取消收录", "Exclude from search") : t("标记收录", "Include in search")}
        busy={pending === "seo"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => (await run("POST", `${base}/seo`, { indexed: !p?.indexable, reason }, { label: "seo", success: p?.indexable ? t("已取消收录", "Excluded from search") : t("已标记为可收录", "Marked as indexable") })) !== null}
      />

      <ReasonDialog
        open={dialog === "visibility"}
        title={t("公开范围", "Visibility")}
        description={t("改动会同时作用于网页、API、RSS、MCP、同步流和搜索索引，并刷新缓存。来源方要求下架时，先核实身份与范围。", "Applies across web, API, RSS, MCP, sync stream, and search index, and refreshes cache. Verify source identity before taking down.")}
        danger={visibility === "withdrawn"}
        confirmLabel={t("应用", "Apply")}
        busy={pending === "visibility"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => (await run("POST", `${base}/visibility`, { visibility, reason, version }, { label: "visibility", success: t("公开范围已更新", "Visibility updated") })) !== null}
      >
        <div className="grid gap-2 sm:grid-cols-3">
          {([
            ["public", t("公开", "Public"), t("正常展示", "Shown normally")],
            ["summary-only", t("仅摘要", "Summary only"), t("不展示正文，保留标题摘要", "Hides full text, keeps headline and summary")],
            ["withdrawn", t("下架", "Withdrawn"), t("所有出口移除，链接 404", "Removed from all outputs; URL returns 404")],
          ] as const).map(([v, label, hint]) => (
            <label key={v} className={`cursor-pointer rounded-card p-3 ring-1 transition-colors ${visibility === v ? "bg-accent-soft ring-accent" : "ring-line-strong hover:bg-bg-sunk"}`}>
              <input type="radio" name="visibility" className="sr-only" checked={visibility === v} onChange={() => setVisibility(v)} />
              <div className="text-ui-label-lg font-medium text-ink">{label}</div>
              <div className="mt-0.5 text-ui-caption text-ink-3">{hint}</div>
            </label>
          ))}
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={dialog === "override"}
        title={t("人工修正", "Manual override")}
        description={t("人工值优先于模型输出，之后的重处理不会覆盖；留空的字段不修正，已有的修正留空即清除。", "Manual values take precedence over model output and survive reprocessing; blank fields are left unchanged or cleared if previously overridden.")}
        confirmLabel={t("保存修正", "Save override")}
        busy={pending === "override"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          const next: Record<string, unknown> = {};
          const clear: string[] = [];
          for (const k of ["title", "summary", "reason"] as const) {
            if (fields[k].trim()) next[k] = fields[k].trim();
            else if (c.override?.fields[k] !== undefined) clear.push(k);
          }
          if (fields.category) next.category = fields.category;
          else if (c.override?.fields.category !== undefined) clear.push("category");
          if (fields.tags.trim()) next.tags = fields.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
          else if (c.override?.fields.tags !== undefined) clear.push("tags");
          if (fields.scoreMode === "none") next.score = null;
          else if (fields.scoreMode === "value") next.score = Number(fields.score);
          else if (c.override?.fields.score !== undefined) clear.push("score");
          for (const k of ["selected", "silent"] as const) {
            if (fields[k] === "true" || fields[k] === "false") next[k] = fields[k] === "true";
            else if (c.override?.fields[k] !== undefined) clear.push(k);
          }
          return (await run("POST", `${base}/override`, { fields: next, clear, reason, version }, { label: "override", success: t("修正已保存并重新发布", "Override saved and republished") })) !== null;
        }}
      >
        <Field label={t("标题", "Title")}><Input value={fields.title} placeholder={p?.title ?? ""} onChange={(e) => setFields({ ...fields, title: e.target.value })} /></Field>
        <Field label={t("摘要", "Summary")}><Textarea rows={3} value={fields.summary} placeholder={p?.summary ?? ""} onChange={(e) => setFields({ ...fields, summary: e.target.value })} /></Field>
        <Field label={t("推荐理由", "Pick reason")}><Textarea rows={2} value={fields.reason} placeholder={p?.reason ?? ""} onChange={(e) => setFields({ ...fields, reason: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("栏目", "Category")}>
            <Select value={fields.category} onChange={(e) => setFields({ ...fields, category: e.target.value })}>
              <option value="">{t("不修正", "No override")}</option>
              {CATEGORY_KEYS.map((k) => <option key={k} value={k}>{categoryLabelUi(k, uiLocale, RU_TAXONOMY)}</option>)}
            </Select>
          </Field>
          <Field label={t("标签（逗号分隔）", "Tags (comma-separated)")}><Input value={fields.tags} onChange={(e) => setFields({ ...fields, tags: e.target.value })} /></Field>
          <Field label={t("评分", "Scoring")}>
            <Select value={fields.scoreMode} onChange={(e) => setFields({ ...fields, scoreMode: e.target.value })}>
              <option value="">{t("按模型", "Use model")}</option>
              <option value="none">{t("撤销评分", "Clear score")}</option>
              <option value="value">{t("人工评分", "Manual score")}</option>
            </Select>
          </Field>
          {fields.scoreMode === "value" && <Field label={t("分数（0–100）", "Score (0–100)")}><Input type="number" min={0} max={100} step="any" required value={fields.score} onChange={(e) => setFields({ ...fields, score: e.target.value })} /></Field>}
          <Field label={t("精选", "Top Pick")}>
            <Select value={fields.selected} onChange={(e) => setFields({ ...fields, selected: e.target.value })}>
              <option value="">{t("按模型", "Use model")}</option>
              <option value="true">{t("强制入选", "Force pick")}</option>
              <option value="false">{t("强制不选", "Force reject")}</option>
            </Select>
          </Field>
          <Field label={t("推送", "Notifications")}>
            <Select value={fields.silent} onChange={(e) => setFields({ ...fields, silent: e.target.value })}>
              <option value="">{t("正常", "Normal")}</option>
              <option value="true">{t("静默（入选也不推送）", "Silent (do not notify even if picked)")}</option>
              <option value="false">{t("取消静默", "Unmute")}</option>
            </Select>
          </Field>
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={dialog === "analyze"}
        title={t("对当前修订重新评估", "Re-evaluate current revision")}
        description={t("会发起一次新的模型调用（计费并记录回执）。同一次提交重复点击不会重复收费。", "Starts a new model call (billed and recorded with a receipt). Duplicate clicks on the same submission are deduplicated.")}
        requireReason={false}
        confirmLabel={t("重新评估", "Re-evaluate")}
        busy={pending === "analyze"}
        onClose={() => setDialog(null)}
        onSubmit={async () => (await run("POST", `${base}/rerun`, { step: "analyze" }, { label: "analyze", success: t("已加入评估队列", "Queued for evaluation") })) !== null}
      />
      <ReasonDialog
        open={dialog === "presentation"}
        title={t("刷新正文展示", "Refresh presentation")}
        description={t("先检查原网页的图片、链接和排版变化。文字内容相同时保留现有摘要、译文、精选和事件归属。", "Checks the original page for image, link, and layout changes. Keeps existing summary, translation, pick status, and story membership when text matches.")}
        requireReason={false}
        confirmLabel={presentation?.ready && presentation.changed ? t("应用展示更新", "Apply presentation update") : t("预览变化", "Preview changes")}
        busy={pending === "presentation"}
        onClose={() => setDialog(null)}
        onSubmit={async () => {
          const apply = presentation?.ready && presentation.changed;
          const result = await run<AdminPresentationRefresh>("POST", `${base}/rerun`,
            { step: "presentation", ...(apply ? { version: presentation.version } : { preview: true }) },
            { label: "presentation", revalidate: !!apply, ...(apply ? { success: t("正文展示已更新", "Presentation updated") } : {}) });
          if (!result) { setPresentation(null); return false; }
          setPresentation(result);
          return result.applied;
        }}
      >
        {presentation && <div className="space-y-2 text-ui-label text-ink-2">
          <p>{t("图片 {before} → {after}，链接 {lBefore} → {lAfter}。", "Images {before} → {after}, links {lBefore} → {lAfter}.", { before: presentation.images.before, after: presentation.images.after, lBefore: presentation.links.before, lAfter: presentation.links.after })}</p>
          <p>{presentation.reason ?? (presentation.changed ? t("可以应用本次展示更新。", "Presentation update is ready to apply.") : t("当前正文展示无需更新。", "Current presentation needs no update."))}</p>
          {presentation.translation === "reused" && <p>{t("中文译文会保留原有文字，并同步图片和链接。", "Existing translation text will be preserved with updated images and links.")}</p>}
        </div>}
      </ReasonDialog>
      <ReasonDialog
        open={dialog === "extract"}
        title={t("重新抽取正文", "Re-extract body")}
        requireReason={false}
        confirmLabel={t("重新抽取", "Re-extract")}
        busy={pending === "extract"}
        onClose={() => setDialog(null)}
        onSubmit={async () => (await run("POST", `${base}/rerun`, { step: "extract" }, { label: "extract", success: t("已加入抽取队列", "Queued for extraction") })) !== null}
      />
      <ReasonDialog
        open={dialog === "group"}
        title={t("重新归组", "Regroup")}
        description={t("人工归组的成员关系不会被覆盖。", "Manual story memberships will not be overwritten.")}
        requireReason={false}
        confirmLabel={t("重新归组", "Regroup")}
        busy={pending === "group"}
        onClose={() => setDialog(null)}
        onSubmit={async () => (await run("POST", `${base}/rerun`, { step: "group" }, { label: "group", success: t("已加入归组队列", "Queued for grouping") })) !== null}
      />
      <ReasonDialog
        open={dialog === "detach"}
        title={t("移出事件", "Detach from story")}
        description={t("这条内容会作为独立内容展示，事件页随之更新。", "This item will be shown standalone and the story page will update.")}
        danger
        confirmLabel={t("移出", "Detach")}
        busy={pending === "detach"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => (await run("POST", `${base}/detach`, { reason }, { label: "detach", success: t("已移出事件", "Detached from story") })) !== null}
      />
      <ReasonDialog
        open={dialog === "merge"}
        title={t("合并事件", "Merge stories")}
        description={t("把事件 #{id}（{title}）并入另一个事件；旧链接会跳转到新事件。", "Merge story #{id} ({title}) into another story; old links will redirect.", { id: story?.story_id ?? "", title: story?.story_title ?? "" })}
        danger
        confirmLabel={t("合并", "Merge")}
        busy={pending === "merge"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (!/^\d+$/.test(mergeInto.trim())) return false;
          return (await run("POST", "/api/admin/stories/merge", { from: story!.story_id, into: Number(mergeInto), reason }, { label: "merge", success: t("事件已合并", "Stories merged") })) !== null;
        }}
      >
        <Field label={t("并入的目标事件编号", "Target story ID")} hint={t("在目标事件任一内容的诊断页里可以看到 #编号", "Visible as #ID on the diagnostics page of any item in the target story")}>
          <Input inputMode="numeric" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} placeholder={t("例如 1234", "e.g. 1234")} />
        </Field>
      </ReasonDialog>
    </AdminPage>
  );
}
