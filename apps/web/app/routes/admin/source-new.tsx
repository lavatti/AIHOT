import { SITE, SOURCE_DEFAULTS } from "@aihot/site";
import { useState } from "react";
import type { Route } from "./+types/source-new";
import type { AdminSourceCreated, AdminSourcePreview } from "@aihot/contracts/admin";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import { AdminPage, Button, Card, Empty, Field, Input, Select, Textarea } from "../../features/admin/ui";
import { Link, useNavigate } from "../../lib/link";
import { useT } from "../../lib/i18n";

export const meta: Route.MetaFunction = () => [{ title: `New Source · ${SITE.name} Admin` }];

const TEMPLATES: Record<string, Record<string, unknown>> = {
  rss: { feedUrl: "https://example.com/feed.xml" },
  web_list: { url: "https://example.com/blog", baseUrl: "https://example.com", itemSelector: "article", linkSelector: "a", titleSelector: "h2", allowUrlPrefixes: ["https://example.com/blog/"] },
  json_list: { url: "https://example.com/api/posts", mode: "json_api", method: "GET", itemsPath: "data.items", titlePaths: ["title"], urlTemplate: "{raw:url}", summaryPaths: ["summary"] },
  x_search: { query: "from:handle -filter:replies", searchType: "Latest" },
  mp_account: { ghid: "gh_", nickname: "" },
  external: {},
};


export default function NewSource() {
  const t = useT();
  const { KIND_LABEL, MODE_LABEL, SELECTION_CLASS_LABEL, TIER_LABEL } = adminLabels(t);
  const navigate = useNavigate();
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ id: "", name: "", kind: "rss", tier: "T2", selection_class: "", participation_mode: "editorial", interval_minutes: 30, site_fulltext: SOURCE_DEFAULTS.siteFulltext, syndicate_fulltext: false, tags: "" });
  const [config, setConfig] = useState(JSON.stringify(TEMPLATES.rss, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AdminSourcePreview | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);

  const parsed = () => {
    try {
      setError(null);
      return JSON.parse(config) as Record<string, unknown>;
    } catch (e) {
      setError(t("配置不是合法 JSON：{msg}", "Configuration is not valid JSON: {msg}", { msg: (e as Error).message }));
      return null;
    }
  };

  return (
    <AdminPage title={t("新建信源", "New Source")} subtitle={t("先判重、先预览：优先 RSS/JSON 等稳定协议；首抓成功且有真实条目才算接入完成。一手身份要有运营主体或官方交叉链接证据。", "Check duplicates and preview first: prefer stable protocols like RSS/JSON. A source is ready once its first fetch succeeds with real items. Official status requires operator or cross-link evidence.")}>
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card title={t("信源定义", "Source definition")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID" hint={t("小写字母、数字和连字符，创建后不可改", "Lowercase letters, digits, and hyphens; immutable after creation")}>
              <Input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value.toLowerCase() })} placeholder="openai-blog" />
            </Field>
            <Field label={t("名称", "Name")}>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("OpenAI 博客", "OpenAI Blog")} />
            </Field>
            <Field label={t("类型", "Type")}>
              <Select
                value={form.kind}
                onChange={(e) => {
                  setForm({ ...form, kind: e.target.value });
                  setConfig(JSON.stringify(TEMPLATES[e.target.value] ?? {}, null, 2));
                  setPreview(null);
                }}
              >
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label={t("采集间隔（分钟）", "Interval (minutes)")}>
              <Input type="number" min={1} max={1440} value={form.interval_minutes} onChange={(e) => setForm({ ...form, interval_minutes: Number(e.target.value) })} />
            </Field>
            <Field label={t("参与方式", "Participation")}>
              <Select value={form.participation_mode} onChange={(e) => setForm({ ...form, participation_mode: e.target.value })}>
                {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label={t("等级", "Tier")} hint={t("仅 T1 为一手信源", "Only T1 sources are official")}>
              <Select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })}>
                {Object.entries(TIER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label={t("类别", "Class")} hint={t("抬高精选门槛，一手身份不变", "Raises selection threshold; official status unchanged")}>
              <Select value={form.selection_class} onChange={(e) => setForm({ ...form, selection_class: e.target.value })}>
                <option value="">{t("无（按等级）", "None (by tier)")}</option>
                {Object.entries(SELECTION_CLASS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label={t("标签（逗号分隔）", "Tags (comma-separated)")}>
              <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
            </Field>
            <div className="flex flex-col justify-end gap-2 text-ui-label text-ink-2">
              {([
                ["site_fulltext", t("站内可展示全文", "Show full text on site")],
                ["syndicate_fulltext", t("对外接口可带全文", "Include full text in public API")],
              ] as const).map(([k, label]) => (
                <label key={k} className="inline-flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="mt-4">
            <Field label={t("采集配置（JSON）", "Fetch config (JSON)")}>
              <Textarea className="font-mono !text-ui-caption" rows={10} value={config} onChange={(e) => setConfig(e.target.value)} spellCheck={false} />
            </Field>
            {error && <div className="mt-1 text-ui-caption-lg text-hot">{error}</div>}
          </div>
          {duplicate && (
            <div className="mt-4 rounded-card bg-amber/10 px-4 py-3 text-ui-label text-ink-2 ring-1 ring-amber/25">
              {t("这个地址已经在监控：", "This URL is already monitored: ")}<Link className="font-medium text-accent" to={`/admin/sources/${encodeURIComponent(duplicate.id)}`}>{duplicate.name}</Link> ({duplicate.id}){t("。没有新建。", ". Not created.")}
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button
              busy={pending === "preview"}
              onClick={async () => {
                const c = parsed();
                if (!c) return;
                const r = await run<AdminSourcePreview>("POST", "/api/admin/sources/preview", { id: form.id || "draft", kind: form.kind, config: c }, { label: "preview", revalidate: false });
                if (r) setPreview(r);
              }}
            >
              {t("预览抓取", "Preview fetch")}
            </Button>
            <Button
              tone="primary"
              busy={pending === "create"}
              disabled={!form.id || !form.name}
              onClick={async () => {
                const c = parsed();
                if (!c) return;
                const r = await run<AdminSourceCreated>(
                  "POST",
                  "/api/admin/sources",
                  { ...form, selection_class: form.selection_class || null, tags: form.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean), config: c },
                  { label: "create", revalidate: false },
                );
                if (!r) return;
                if (r.created) navigate(`/admin/sources/${encodeURIComponent(r.source.id)}`);
                else setDuplicate(r.duplicate);
              }}
            >
              {t("创建", "Create")}
            </Button>
          </div>
        </Card>
        <Card title={preview ? t("预览：{count} 条（{ms}ms）", "Preview: {count} items ({ms}ms)", { count: preview.count, ms: preview.ms }) : t("预览", "Preview")}>
          {!preview ? (
            <Empty>{t("填好配置后点“预览抓取”，这里显示将会采集到的条目（不入库）。", "Fill in the configuration and click \"Preview fetch\" to inspect items before saving.")}</Empty>
          ) : preview.items.length ? (
            <ul className="space-y-3">
              {preview.items.map((i) => (
                <li key={i.url} className="text-ui-label">
                  <a href={i.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:text-accent">{i.title}</a>
                  <div className="text-ui-caption text-ink-4">{i.publishedAt ? bj(i.publishedAt, true) : t("无发布时间", "No publish date")}</div>
                  {i.excerpt && <div className="mt-0.5 line-clamp-2 text-ui-caption-lg text-ink-3">{i.excerpt}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t("没有抓到条目。", "No items fetched.")}</Empty>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}
