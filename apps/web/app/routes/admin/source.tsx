import { SITE } from "@aihot/site";
import { useEffect, useState } from "react";
import type { Route } from "./+types/source";
import { REPLACEABLE_SOURCE_KINDS, type AdminSource, type AdminSourceDetail, type AdminSourcePreview, type AdminSourceUpdate } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, duration, num } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, DataTable, Dot, Empty, Field, healthTone, Input, Json, KV, ReasonDialog, Select, Stat, Textarea, Time } from "../../features/admin/ui";
import { Link, useNavigate } from "../../lib/link";
import { useT } from "../../lib/i18n";


/** X runs: pages read, and older stretches still to read (backlog) or given up (dropped). */



export async function loader({ request, params }: Route.LoaderArgs) {
  return adminGet<AdminSourceDetail>(request, `/api/admin/sources/${encodeURIComponent(params.id)}`);
}

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.source.name ?? "Source"} · ${SITE.name} Admin` }];

type Draft = Pick<AdminSource, "name" | "kind" | "interval_minutes" | "tier" | "selection_class" | "participation_mode" | "uses" | "signal_group_id" | "owner_entity_id" | "site_fulltext" | "syndicate_fulltext"> & { tags: string; config: string };

function draftOf(s: AdminSource): Draft {
  return {
    name: s.name,
    kind: s.kind,
    interval_minutes: s.interval_minutes,
    tier: s.tier,
    selection_class: s.selection_class,
    participation_mode: s.participation_mode,
    uses: s.uses,
    signal_group_id: s.signal_group_id,
    owner_entity_id: s.owner_entity_id,
    site_fulltext: s.site_fulltext,
    syndicate_fulltext: s.syndicate_fulltext,
    tags: s.tags.join(", "),
    config: JSON.stringify(s.config, null, 2),
  };
}

export default function SourceDetail({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const navigate = useNavigate();
  const { HEALTH_LABEL, KIND_LABEL, MODE_LABEL, SELECTION_CLASS_LABEL, TIER_LABEL, VISIBILITY_LABEL } = adminLabels(t);
  const { source: s, runs, items, stats, history, useLabels } = loaderData;
  const { run, pending } = useAdminAction();
  const [draft, setDraft] = useState<Draft>(() => draftOf(s));
  const [preview, setPreview] = useState<AdminSourcePreview | null>(null);
  const [dialog, setDialog] = useState<null | "save" | "toggle" | "delete">(null);
  const [configError, setConfigError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(draftOf(s));
  }, [s.id, s.updated_at]);
  const base = `/api/admin/sources/${encodeURIComponent(s.id)}`;

  const patch = (): AdminSourceUpdate["patch"] | null => {
    let config: unknown;
    try {
      config = JSON.parse(draft.config);
      setConfigError(null);
    } catch (e) {
      setConfigError(t("配置不是合法 JSON：{msg}", "Configuration is not valid JSON: {msg}", { msg: (e as Error).message }));
      return null;
    }
    const next: Record<string, unknown> = {
      ...draft,
      tags: draft.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean),
      config,
      interval_minutes: Number(draft.interval_minutes),
      signal_group_id: draft.signal_group_id || null,
      owner_entity_id: draft.owner_entity_id || null,
    };
    const before = draftOf(s) as Record<string, unknown>;
    const changed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(next)) {
      const was = k === "tags" ? s.tags : k === "config" ? s.config : before[k];
      if (JSON.stringify(v) !== JSON.stringify(was)) changed[k] = v;
    }
    if (draft.kind !== s.kind) changed.config = config;
    return changed as AdminSourceUpdate["patch"];
  };
  const changes = (() => {
    try {
      return Object.keys(patchPreview(draft, s)).length;
    } catch {
      return 1;
    }
  })();

  return (
    <AdminPage
      title={
        <span className="flex flex-wrap items-center gap-2">
          {s.name}
          <Badge>{KIND_LABEL[s.kind] ?? s.kind}</Badge>
          <Badge tone={s.participation_mode === "editorial" ? "accent" : "muted"}>{MODE_LABEL[s.participation_mode]}</Badge>
          {s.uses.map((u) => <Badge key={u} tone="info">{useLabels[u] ?? u}</Badge>)}
        </span>
      }
      subtitle={<span className="font-mono text-ui-caption">{s.id}</span>}
      actions={
        <>
          <Button
            busy={pending === "preview"}
            onClick={async () => {
              const p = patch();
              if (!p) return;
              const r = changes && (REPLACEABLE_SOURCE_KINDS as readonly string[]).includes(draft.kind)
                ? await run<AdminSourcePreview>("POST", "/api/admin/sources/preview", { id: s.id, kind: draft.kind, config: p.config ?? s.config, participation_mode: draft.participation_mode }, { label: "preview", revalidate: false })
                : await run<AdminSourcePreview>("POST", `${base}/preview`, undefined, { label: "preview", revalidate: false });
              if (r) setPreview(r);
            }}
          >
            {t("预览当前配置", "Preview config")}
          </Button>
          <Button busy={pending === "fetch"} onClick={() => run("POST", `${base}/fetch`, undefined, { label: "fetch", success: t("已加入采集队列", "Queued for fetch") })}>
            {t("立即采集", "Fetch now")}
          </Button>
          <Button tone={s.enabled ? "secondary" : "primary"} onClick={() => setDialog("toggle")}>
            {s.enabled ? t("暂停", "Pause") : t("恢复", "Resume")}
          </Button>
          <Button
            tone="danger"
            disabled={stats.total > 0}
            title={stats.total > 0 ? t("已有采集内容，请先暂停而不要删除", "Cannot delete a source with collected articles; pause it instead") : undefined}
            onClick={() => setDialog("delete")}
          >
            {t("删除", "Delete")}
          </Button>
        </>
      }
    >
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label={t("健康", "Health")}
          value={
            <span className="inline-flex items-center gap-2 text-ui-heading-sm">
              <Dot tone={s.enabled ? healthTone(s.health) : "muted"} />
              {s.enabled ? HEALTH_LABEL[s.health] ?? s.health : t("已暂停", "Paused")}
            </span>
          }
          hint={s.fail_count ? t("连续失败 {n} 次", "{n} consecutive failures", { n: s.fail_count }) : t("上次成功 {time}", "Last OK {time}", { time: s.last_ok_at ? bj(s.last_ok_at) : "—" })}
        />
        <Stat label={t("累计条目", "Total items")} value={num(stats.total)} />
        <Stat label={t("近 7 天", "Last 7d")} value={num(stats.last7d)} />
        <Stat label={t("入选精选", "Picked")} value={num(stats.selected)} />
      </div>
      {s.last_error && s.health !== "ok" && <div className="mb-5 rounded-card bg-hot-soft px-4 py-3 text-ui-label text-hot ring-1 ring-hot/20">{s.last_error}</div>}

      {preview && (
        <Card className="mb-5" title={t("预览：{count} 条（{ms}ms，未入库）", "Preview: {count} items ({ms}ms, not saved)", { count: preview.count, ms: preview.ms })} right={<Button size="sm" tone="ghost" onClick={() => setPreview(null)}>{t("收起", "Collapse")}</Button>}>
          {preview.items.length ? (
            <ul className="space-y-2.5">
              {preview.items.map((i) => (
                <li key={i.url} className="text-ui-label">
                  <a href={i.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:text-accent">{i.title}</a>
                  <div className="text-ui-caption text-ink-4">{i.publishedAt ? bj(i.publishedAt, true) : t("无发布时间", "No publish date")} · {i.url}</div>
                  {i.excerpt && <div className="mt-0.5 line-clamp-2 text-ui-caption-lg text-ink-3">{i.excerpt}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t("没有抓到条目。检查地址、选择器或登录要求。", "No items fetched. Check the URL, selectors, or login requirements.")}</Empty>
          )}
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          <Card title={t("设置", "Settings")} right={<span>{t("版本", "Version")} {bj(s.updated_at, true)}</span>}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("名称", "Name")}>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              {(REPLACEABLE_SOURCE_KINDS as readonly string[]).includes(s.kind) && (
                <Field label={t("采集方式", "Fetch method")} hint={t("调整后保留信源与历史内容；请填写对应的完整配置并预览", "Keeps source and history; enter the full config for the new method and preview")}>
                  <Select value={draft.kind} onChange={(e) => { setDraft({ ...draft, kind: e.target.value }); setPreview(null); }}>
                    {REPLACEABLE_SOURCE_KINDS.map(kind => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}
                  </Select>
                </Field>
              )}
              <Field label={t("采集间隔（分钟）", "Interval (minutes)")}>
                <Input type="number" min={1} max={1440} value={draft.interval_minutes} onChange={(e) => setDraft({ ...draft, interval_minutes: Number(e.target.value) })} />
              </Field>
              <Field label={t("参与方式", "Participation")} hint={t("氛围只作热点讨论证据，不单独成为内容", "Signal-only sources count toward trend heat but do not publish standalone items")}>
                <Select value={draft.participation_mode} onChange={(e) => setDraft({ ...draft, participation_mode: e.target.value })}>
                  {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              {Object.keys(useLabels).length > 0 && (
                <Field label={t("其他用途", "Other uses")}>
                  <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1.5 text-ui-label text-ink-2">
                    {Object.entries(useLabels).map(([u, label]) => (
                      <label key={u} className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--accent)]"
                          checked={draft.uses.includes(u)}
                          onChange={(e) => setDraft({ ...draft, uses: Object.keys(useLabels).filter((k) => (k === u ? e.target.checked : draft.uses.includes(k))) })}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </Field>
              )}
              <Field label={t("等级", "Tier")} hint={t("仅 T1 为一手信源", "Only T1 sources are official")}>
                <Select value={draft.tier} onChange={(e) => setDraft({ ...draft, tier: e.target.value })}>
                  {Object.entries(TIER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label={t("类别", "Class")} hint={t("抬高精选门槛，一手身份不变", "Raises selection threshold; official status unchanged")}>
                <Select value={draft.selection_class ?? ""} onChange={(e) => setDraft({ ...draft, selection_class: e.target.value || null })}>
                  <option value="">{t("无（按等级）", "None (by tier)")}</option>
                  {Object.entries(SELECTION_CLASS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label={t("讨论分组 ID", "Discussion group ID")} hint={t("同一机构的多个账号共用，热度只算一次", "Shared by multiple accounts of the same org so heat counts once")}>
                <Input value={draft.signal_group_id ?? ""} onChange={(e) => setDraft({ ...draft, signal_group_id: e.target.value })} />
              </Field>
              <Field label={t("运营主体 ID", "Owner entity ID")}>
                <Input value={draft.owner_entity_id ?? ""} onChange={(e) => setDraft({ ...draft, owner_entity_id: e.target.value })} />
              </Field>
              <Field label={t("标签（逗号分隔）", "Tags (comma-separated)")}>
                <Input value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
              </Field>
              <div className="flex flex-col justify-end gap-2 text-ui-label text-ink-2">
                {([
                  ["site_fulltext", t("站内可展示全文", "Show full text on site")],
                  ["syndicate_fulltext", t("对外接口可带全文", "Include full text in public API")],
                ] as const).map(([k, label]) => (
                  <label key={k} className="inline-flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.checked })} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="mt-4">
              <Field label={t("采集配置（JSON）", "Fetch config (JSON)")}>
                <Textarea className="font-mono !text-ui-caption" rows={Math.min(18, draft.config.split("\n").length + 1)} value={draft.config} onChange={(e) => setDraft({ ...draft, config: e.target.value })} spellCheck={false} />
              </Field>
              {configError && <div className="mt-1 text-ui-caption-lg text-hot">{configError}</div>}
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              {changes > 0 && <span className="text-ui-caption-lg text-ink-3">{t("{n} 项改动未保存", "{n} unsaved changes", { n: changes })}</span>}
              <Button tone="ghost" disabled={!changes} onClick={() => setDraft(draftOf(s))}>{t("还原", "Reset")}</Button>
              <Button tone="primary" disabled={!changes} onClick={() => patch() && setDialog("save")}>{t("保存", "Save")}</Button>
            </div>
          </Card>

          <Card title={t("最近条目", "Recent items")} pad={false}>
            <DataTable
              rows={items}
              rowKey={(r) => r.id}
              empty={t("还没有采集到内容", "No items collected yet")}
              columns={[
                {
                  key: "t",
                  label: t("标题", "Title"),
                  render: (r) => (
                    <Link to={`/admin/content/${r.id}`} className="line-clamp-2 min-w-[260px] text-ink hover:text-accent">{r.title_zh || r.title}</Link>
                  ),
                },
                { key: "s", label: t("状态", "Status"), render: (r) => <span className="flex flex-wrap gap-1">{r.selected && <Badge tone="accent">{t("精选", "Top Pick")}</Badge>}{r.visibility && r.visibility !== "public" && <Badge tone="warn">{VISIBILITY_LABEL[r.visibility]}</Badge>}<Badge>{r.processing_state}</Badge></span> },
                { key: "d", label: t("发现", "Discovered"), render: (r) => <Time at={r.discovered_at} /> },
              ]}
            />
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card title={t("状态", "Status")}>
            <KV
              items={[
                [t("上次抓取", "Last fetch"), s.last_fetch_at ? bj(s.last_fetch_at, true) : null],
                [t("上次成功", "Last OK"), s.last_ok_at ? bj(s.last_ok_at, true) : null],
                [t("下次抓取", "Next fetch"), s.next_fetch_at ? bj(s.next_fetch_at, true) : null],
                [t("创建", "Created"), bj(s.created_at, true)],
              ]}
            />
            {s.cursor && <div className="mt-3"><Json value={s.cursor} label={t("游标", "Cursor")} /></div>}
          </Card>
          <Card title={t("采集记录", "Fetch runs")} pad={false}>
            <DataTable
              minWidth={false}
              dense
              rows={runs}
              rowKey={(r) => r.id}
              empty={t("还没有采集记录", "No fetch runs yet")}
              columns={[
                { key: "at", label: t("时间", "Time"), render: (r) => <span className="num whitespace-nowrap">{bj(r.started_at)}</span> },
                {
                  key: "st",
                  label: t("结果", "Result"),
                  render: (r) => (
                    <span className="inline-flex flex-wrap gap-1">
                      <Badge tone={r.status === "ok" ? "ok" : r.status === "failed" ? "bad" : "muted"} title={r.error ?? undefined}>{r.status}</Badge>
                      {!!r.detail?.dropped && <Badge tone="bad" title={t("有一段更早的帖子没能读完，其中的内容可能漏采", "An earlier stretch of posts could not be read; some items may have been missed")}>{t("可能漏采", "May miss items")}</Badge>}
                      {!r.detail?.dropped && !!r.detail?.backlog && <Badge tone="warn" title={t("帖子多于一轮能读的页数，余下的在后面几轮接着读", "More posts than one run can read; the rest continues in subsequent runs")}>{t("续读 {n} 段", "Backlog {n}", { n: r.detail.backlog })}</Badge>}
                    </span>
                  ),
                },
                { key: "n", label: t("发现/新增", "Found/New"), align: "right", render: (r) => `${r.found_count ?? "—"}/${r.new_count ?? "—"}` },
                { key: "ms", label: t("耗时", "Duration"), align: "right", render: (r) => duration(r.started_at, r.finished_at) },
              ]}
            />
          </Card>
          <Card title={t("修改记录", "Change history")}>
            {history.length ? (
              <ul className="space-y-3 text-ui-caption-lg">
                {history.map((h, i) => (
                  <li key={i}>
                    <div className="text-ink-2"><span className="font-medium">{h.action}</span> · {h.actor} · {bj(h.created_at)}</div>
                    {h.reason && <div className="text-ink-3">{h.reason}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{t("没有人工修改", "No manual changes")}</Empty>
            )}
          </Card>
        </div>
      </div>

      <ReasonDialog
        open={dialog === "save"}
        title={t("保存信源设置", "Save source settings")}
        description={`${draft.kind !== s.kind ? t("采集方式由 {from} 调整为 {to}，保留历史内容。", "Fetch method changed from {from} to {to}; history kept.", { from: KIND_LABEL[s.kind], to: KIND_LABEL[draft.kind] }) : ""}${t("将修改：{fields}", "Will update: {fields}", { fields: Object.keys(patchPreview(draft, s)).join(", ") || t("无", "none") })}`}
        busy={pending === "save"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          const p = patch();
          if (!p) return false;
          const body: AdminSourceUpdate = { patch: p, version: new Date(s.updated_at).toISOString(), reason };
          const r = await run("PATCH", base, body, { label: "save", success: t("已保存", "Saved") });
          return r !== null;
        }}
      />
      <ReasonDialog
        open={dialog === "toggle"}
        title={s.enabled ? t("暂停这个信源", "Pause this source") : t("恢复这个信源", "Resume this source")}
        description={s.enabled ? t("暂停后不再采集，已有内容和历史保留。", "Stops fetching while keeping existing items and history.") : t("恢复后会立即排队采集一次。", "Queues an immediate fetch upon resuming.")}
        danger={s.enabled}
        confirmLabel={s.enabled ? t("暂停", "Pause") : t("恢复", "Resume")}
        busy={pending === "toggle"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          const r = await run("PATCH", base, { patch: { enabled: !s.enabled }, version: new Date(s.updated_at).toISOString(), reason }, { label: "toggle", success: s.enabled ? t("已暂停", "Paused") : t("已恢复", "Resumed") });
          return r !== null;
        }}
      />
      <ReasonDialog
        open={dialog === "delete"}
        title={t("删除这个信源", "Delete this source")}
        description={t("仅可删除尚无采集内容的信源；删除后将移除其运行记录并写入审计日志。", "Only sources without collected articles can be deleted. Removes fetch runs and records an audit entry.")}
        danger
        confirmLabel={t("删除", "Delete")}
        busy={pending === "delete"}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          const r = await run("DELETE", base, { reason }, { label: "delete", success: t("已删除", "Deleted"), revalidate: false });
          if (r !== null) {
            navigate("/admin/sources");
            return true;
          }
          return false;
        }}
      />
    </AdminPage>
  );
}

/** Field names that differ from the saved source (for the confirmation text). */
function patchPreview(draft: Draft, s: AdminSource): Record<string, true> {
  const out: Record<string, true> = {};
  const saved = draftOf(s);
  for (const k of Object.keys(draft) as Array<keyof Draft>) {
    if (k === "config") {
      try {
        if (JSON.stringify(JSON.parse(draft.config)) !== JSON.stringify(s.config)) out.config = true;
      } catch {
        out.config = true;
      }
    } else if (String(draft[k] ?? "") !== String(saved[k] ?? "")) out[k] = true;
  }
  return out;
}
