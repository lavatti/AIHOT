import { ABOUT, ADMIN, SITE } from "@aihot/site";
import { useRef, useState } from "react";
import { useRevalidator } from "react-router";
import type { Route } from "./+types/settings";
import type { AdminSettings } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { adminLabels } from "../../features/admin/labels";
import {
  DEFAULT_DARK_PALETTE,
  DEFAULT_LIGHT_PALETTE,
  SITE_COLOR_PRESETS,
  SITE_LAYOUT_THEMES,
  type SiteAppearance,
  type SiteLayoutThemeId,
  type ThemePalette,
} from "@aihot/contracts/site";
import type { UiLocale } from "@aihot/contracts/ui-locale";
import { AdminPage, Badge, Button, Card, DataTable, Input, ReasonDialog } from "../../features/admin/ui";
import { toast } from "../../features/admin/toast";
import { useT } from "../../lib/i18n";
import { useUiLocale } from "../../lib/ui-locale";
import { HEX_COLOR_RE, normalizePalette, syncCustomThemeStyle } from "../../lib/appearance";


export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminSettings>(request, "/api/admin/settings");
}

export const meta: Route.MetaFunction = () => [{ title: `Settings · ${SITE.name} Admin` }];

function QrSlot({ slot, label, src }: { slot: "wechatQr" | "feishuQr"; label: string; src: string | null }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-4">
      {src ? <img src={src} alt={label} className="size-28 rounded-card bg-white object-contain p-1.5 ring-1 ring-line" /> : <div className="flex size-28 shrink-0 items-center justify-center rounded-card bg-surface text-sm text-ink-4 ring-1 ring-line">{t("未设置", "Not set")}</div>}
      <div>
        <div className="text-ui-body-sm font-medium text-ink">{label}</div>
        <div className="mt-0.5 break-all font-mono text-ui-caption-md text-ink-4">{src}</div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) return toast(t("图片最大 2MB", "Image must be 2 MB or smaller"), "error");
            const image = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            setPendingImage(image);
          }}
        />
        <Button className="mt-2" size="sm" busy={pending === `qr-${slot}`} onClick={() => input.current?.click()}>{t("更换图片", "Replace image")}</Button>
        <ReasonDialog
          open={pendingImage !== null}
          title={`${t("更换图片", "Replace image")}: ${label}`}
          description={t("确认更新关于页展示的联系二维码。", "Confirm updating the contact QR image shown on the About page.")}
          confirmLabel={t("确认更换", "Confirm replace")}
          busy={pending === `qr-${slot}`}
          onClose={() => setPendingImage(null)}
          onSubmit={async (reason) => {
            if (!pendingImage) return false;
            const r = await run("POST", "/api/admin/settings/contact-qr", { slot, image: pendingImage, reason }, { label: `qr-${slot}`, success: t("{label}已更换，关于页 5 分钟内更新", "{label} updated; About page refreshes within 5 minutes", { label }) });
            return r !== null;
          }}
        />
      </div>
    </div>
  );
}

function BudgetRow({ b }: { b: AdminSettings["budgets"][number] }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const [v, setV] = useState({ perMinute: b.per_minute, perHour: b.per_hour, perDay: b.per_day });
  const [open, setOpen] = useState(false);
  const changed = v.perMinute !== b.per_minute || v.perHour !== b.per_hour || v.perDay !== b.per_day;
  return (
    <tr className="border-b border-line/70 last:border-0">
      <td className="px-3 py-2 font-mono text-ui-caption-lg">{b.service}</td>
      {(["perMinute", "perHour", "perDay"] as const).map((k) => (
        <td key={k} className="px-3 py-2">
          <Input
            type="number"
            min={0}
            aria-label={`${b.service} ${k === "perMinute" ? "per minute" : k === "perHour" ? "per hour" : "per day"}`}
            className="!w-24 !py-1 text-right tabular-nums"
            value={v[k]}
            onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}
          />
        </td>
      ))}
      <td className="num px-3 py-2 text-right text-ink-3">{num(b.used_hour)} / {num(b.used_day)}</td>
      <td className="px-3 py-2 text-right">
        <Button size="sm" tone="primary" disabled={!changed} onClick={() => setOpen(true)}>{t("保存", "Save")}</Button>
        <ReasonDialog
          open={open}
          title={t("调整 {service} 的请求上限", "Adjust rate limit for {service}", { service: b.service })}
          description={t("上限是付费请求的熔断：超过后请求暂停并按窗口重试。填 0 表示立即停用这个服务。", "Rate limits act as a circuit breaker for paid requests: once exceeded, calls pause and retry per window. Enter 0 to disable this service immediately.") + (ADMIN?.budgetNote ? ` ${ADMIN.budgetNote}` : "")}
          confirmLabel={t("保存", "Save")}
          busy={pending === "budget"}
          onClose={() => setOpen(false)}
          onSubmit={async (reason) => (await run("PUT", `/api/admin/budgets/${encodeURIComponent(b.service)}`, { ...v, reason }, { label: "budget", success: t("上限已更新", "Limit updated") })) !== null}
        />
      </td>
    </tr>
  );
}

function TargetToggle({ target, label }: { target: AdminSettings["targets"][number]; label: string }) {
  const { run, pending } = useAdminAction();
  const t = useT();
  const [open, setOpen] = useState(false);
  const actionLabel = target.enabled ? t("停用", "Disable") : t("启用", "Enable");
  return (
    <>
      <Button size="sm" tone={target.enabled ? "danger" : "primary"} onClick={() => setOpen(true)}>{actionLabel}</Button>
      <ReasonDialog
        open={open}
        title={`${actionLabel}: ${label}`}
        description={target.enabled ? t("停用后新的推送不再发往这个群。", "Once disabled, new notifications will no longer be sent to this destination.") : t("启用时间会被记录：启用之前的内容不会补推。开发与彩排环境即使启用也不会真的发出。", "Activation time is recorded: earlier items are not backfilled. Dev and staging environments never send real notifications even when enabled.")}
        danger={target.enabled}
        confirmLabel={actionLabel}
        busy={pending === "target"}
        onClose={() => setOpen(false)}
        onSubmit={async (reason) => (await run("POST", `/api/admin/notify-targets/${encodeURIComponent(target.key)}`, { enabled: !target.enabled, reason }, { label: "target", success: t("已更新", "Updated") })) !== null}
      />
    </>
  );
}

function isPaletteValid(palette: ThemePalette): boolean {
  return (
    HEX_COLOR_RE.test(palette.bg.trim()) &&
    HEX_COLOR_RE.test(palette.surface.trim()) &&
    HEX_COLOR_RE.test(palette.sidebar.trim()) &&
    HEX_COLOR_RE.test(palette.accent.trim())
  );
}

function palettesEqual(a: ThemePalette, b: ThemePalette): boolean {
  return (
    a.bg.trim().toLowerCase() === b.bg.trim().toLowerCase() &&
    a.surface.trim().toLowerCase() === b.surface.trim().toLowerCase() &&
    a.sidebar.trim().toLowerCase() === b.sidebar.trim().toLowerCase() &&
    a.accent.trim().toLowerCase() === b.accent.trim().toLowerCase()
  );
}

function InterfaceAndThemeCard({
  initialPublicLocales,
  initialAdminLocales,
  initialAppearance,
}: {
  initialPublicLocales: UiLocale[];
  initialAdminLocales: UiLocale[];
  initialAppearance: SiteAppearance;
}) {
  const { run, pending } = useAdminAction();
  const revalidator = useRevalidator();
  const t = useT();
  const uiLocale = useUiLocale();

  const [pubRu, setPubRu] = useState(initialPublicLocales.includes("ru"));
  const [pubZh, setPubZh] = useState(initialPublicLocales.includes("zh"));
  const [admRu, setAdmRu] = useState(initialAdminLocales.includes("ru"));
  const [admZh, setAdmZh] = useState(initialAdminLocales.includes("zh"));

  const initialLayout: SiteLayoutThemeId = initialAppearance.layout ?? "editorial-hero";
  const [layout, setLayout] = useState<SiteLayoutThemeId>(initialLayout);
  const [mode, setMode] = useState<"default" | "custom">(initialAppearance.mode);
  const [lightPalette, setLightPalette] = useState<ThemePalette>(
    initialAppearance.mode === "custom" ? initialAppearance.light : { ...DEFAULT_LIGHT_PALETTE },
  );
  const [darkPalette, setDarkPalette] = useState<ThemePalette>(
    initialAppearance.mode === "custom" && initialAppearance.dark ? initialAppearance.dark : { ...DEFAULT_DARK_PALETTE },
  );
  const [confirmMode, setConfirmMode] = useState<"locales" | "appearance" | null>(null);

  const nextPublic: UiLocale[] = ["en", ...(pubRu ? ["ru" as const] : []), ...(pubZh ? ["zh" as const] : [])];
  const nextAdmin: UiLocale[] = ["en", ...(admRu ? ["ru" as const] : []), ...(admZh ? ["zh" as const] : [])];
  const localesChanged =
    pubRu !== initialPublicLocales.includes("ru") ||
    pubZh !== initialPublicLocales.includes("zh") ||
    admRu !== initialAdminLocales.includes("ru") ||
    admZh !== initialAdminLocales.includes("zh");

  const shownLight = mode === "default" ? DEFAULT_LIGHT_PALETTE : lightPalette;
  const shownDark = mode === "default" ? DEFAULT_DARK_PALETTE : darkPalette;
  const paletteValid = mode === "default" || (isPaletteValid(lightPalette) && isPaletteValid(darkPalette));
  const initialDark = initialAppearance.dark ?? DEFAULT_DARK_PALETTE;
  const appearanceChanged =
    layout !== initialLayout ||
    mode !== initialAppearance.mode ||
    (mode === "custom" && (
      !palettesEqual(lightPalette, initialAppearance.light) ||
      !palettesEqual(darkPalette, initialDark)
    ));

  const tokenLabels: Array<{ key: keyof ThemePalette; label: string }> = [
    { key: "bg", label: t("页面背景", "Page Background") },
    { key: "surface", label: t("卡片表面", "Card Surface") },
    { key: "sidebar", label: t("侧边栏", "Sidebar") },
    { key: "accent", label: t("主题强调色", "Primary Accent") },
  ];

  const themeSections = [
    {
      id: "light" as const,
      title: t("浅色主题颜色 (4 色)", "Light Theme Colors (4 Tokens)"),
      defaults: DEFAULT_LIGHT_PALETTE,
      shown: shownLight,
      setPalette: setLightPalette,
    },
    {
      id: "dark" as const,
      title: t("深色主题颜色 (4 色)", "Dark Theme Colors (4 Tokens)"),
      defaults: DEFAULT_DARK_PALETTE,
      shown: shownDark,
      setPalette: setDarkPalette,
    },
  ];

  return (
    <Card title={t("界面语言与站点配色", "Interface Languages & Site Colors")} className="mb-5">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <div className="text-ui-body-sm font-medium text-ink">{t("主站可选界面语言", "Public Site UI Languages")}</div>
            <p className="mt-1 text-ui-caption text-ink-3">
              {t("English 为默认语言且不可停用；停用后主站隐藏对应按钮。", "English is the required default and cannot be disabled. Disabling a language hides its button on the public site.")}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-4 text-ui-label">
              <Badge tone="ok">English (en) · {t("默认必选", "Default")}</Badge>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={pubRu} onChange={(e) => setPubRu(e.target.checked)} className="size-4 accent-accent" />
                <span>Русский (ru)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={pubZh} onChange={(e) => setPubZh(e.target.checked)} className="size-4 accent-accent" />
                <span>{t("中文 (zh)", "Chinese (zh)")}</span>
              </label>
            </div>
          </div>

          <div className="border-t border-line pt-3">
            <div className="text-ui-body-sm font-medium text-ink">{t("后台可选界面语言", "Admin Panel UI Languages")}</div>
            <p className="mt-1 text-ui-caption text-ink-3">
              {t("独立控制管理后台的语言切换按钮（不影响主站）。", "Independently controls which UI language buttons are shown inside the Admin Panel.")}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-4 text-ui-label">
              <Badge tone="ok">English (en) · {t("默认必选", "Default")}</Badge>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={admRu} onChange={(e) => setAdmRu(e.target.checked)} className="size-4 accent-accent" />
                <span>Русский (ru)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={admZh} onChange={(e) => setAdmZh(e.target.checked)} className="size-4 accent-accent" />
                <span>{t("中文 (zh)", "Chinese (zh)")}</span>
              </label>
            </div>
          </div>

          <Button
            size="sm"
            disabled={!localesChanged}
            busy={pending === "ui-locales"}
            onClick={() => setConfirmMode("locales")}
          >
            {t("保存语言设置", "Save Languages")}
          </Button>

          <div className="border-t border-line pt-4">
            <div className="text-ui-body-sm font-medium text-ink">
              {t("页面布局主题", "Page Layout Theme")}
            </div>
            <p className="mt-1 text-ui-caption text-ink-3">
              {t(
                "选择首页与模块区块的排版结构（独立于颜色配置，可随时扩展新主题）。",
                "Choose the homepage and block arrangement independently of colors. Additional layout themes can be registered over time.",
              )}
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2" data-testid="layout-theme-selector">
              {SITE_LAYOUT_THEMES.map((theme) => {
                const selected = layout === theme.id;
                const title = uiLocale === "ru" ? theme.labelRu : uiLocale === "zh" ? theme.labelZh : theme.label;
                const desc = uiLocale === "ru" ? theme.descriptionRu : uiLocale === "zh" ? theme.descriptionZh : theme.description;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    data-testid={`layout-theme-${theme.id}`}
                    aria-pressed={selected}
                    onClick={() => setLayout(theme.id)}
                    className={`rounded-card border p-3 text-left transition-colors ${
                      selected
                        ? "border-accent bg-accent-softer ring-1 ring-accent/40"
                        : "border-line bg-surface hover:border-line-strong"
                    }`}
                  >
                    <div className="mb-2 flex h-12 w-full flex-col gap-1 rounded border border-line-soft bg-bg p-1.5" aria-hidden="true">
                      <div className="flex h-1.5 w-full items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-accent/80" />
                        <span className="h-1 flex-1 rounded bg-line" />
                      </div>
                      {theme.id === "editorial-hero" ? (
                        <div className="grid flex-1 grid-cols-5 gap-1">
                          <div className="col-span-3 rounded bg-accent/18" />
                          <div className="col-span-2 grid grid-cols-2 gap-0.5">
                            <span className="rounded bg-line" />
                            <span className="rounded bg-line" />
                            <span className="rounded bg-line" />
                            <span className="rounded bg-line" />
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-1 flex-col gap-1">
                          <span className="h-2.5 w-full rounded bg-surface ring-1 ring-line-soft" />
                          <span className="h-2.5 w-full rounded bg-surface ring-1 ring-line-soft" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ui-body-sm font-semibold text-ink">{title}</span>
                      {selected && <Badge tone="ok">{t("当前", "Active")}</Badge>}
                    </div>
                    <p className="mt-1 text-ui-caption leading-snug text-ink-3">{desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-ui-body-sm font-medium text-ink">{t("站点颜色配置 (4 色)", "Site Colors (4 Tokens)")}</div>
            <div className="inline-flex rounded-control border border-line bg-bg-sunk p-0.5 text-ui-caption">
              <button
                type="button"
                onClick={() => setMode("default")}
                className={`rounded-control px-2.5 py-1 transition-colors ${mode === "default" ? "bg-surface font-medium text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}
              >
                {t("默认 (Default)", "Default")}
              </button>
              <button
                type="button"
                onClick={() => setMode("custom")}
                className={`rounded-control px-2.5 py-1 transition-colors ${mode === "custom" ? "bg-surface font-medium text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}
              >
                {t("自定义 (Custom)", "Custom")}
              </button>
            </div>
          </div>
          <p className="mt-1 text-ui-caption text-ink-3">
            {mode === "default"
              ? t("当前展示默认纸张配色代码；选择下方预设或切换到 Custom 可同时定制浅色与深色。", "Showing Default Paper hex codes. Pick a color preset below or switch to Custom to edit both Light and Dark.")
              : t("直接输入或粘贴 4 个 #RRGGBB 颜色代码，或点击预设一键填入浅色和深色。", "Enter or paste 4 #RRGGBB hex codes, or pick a preset to fill both Light and Dark palettes.")}
          </p>

          <div className="mt-2.5 flex flex-wrap gap-1.5" data-testid="color-presets">
            {SITE_COLOR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`color-preset-${preset.id}`}
                onClick={() => {
                  setMode("custom");
                  setLightPalette({ ...preset.light });
                  setDarkPalette({ ...preset.dark });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-ui-caption text-ink-2 transition-colors hover:border-accent/50 hover:text-ink"
              >
                <span className="flex overflow-hidden rounded-full border border-line-soft">
                  <span className="h-2.5 w-2.5" style={{ backgroundColor: preset.light.accent }} />
                  <span className="h-2.5 w-2.5" style={{ backgroundColor: preset.dark.bg }} />
                </span>
                <span>{uiLocale === "ru" ? preset.labelRu : preset.label}</span>
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5" data-testid="theme-live-preview">
            {(
              [
                { label: t("浅色预览", "Light preview"), pal: shownLight, ink: "#1f2933" },
                { label: t("深色预览", "Dark preview"), pal: shownDark, ink: "#e6edf0" },
              ] as const
            ).map(({ label, pal, ink }) => (
              <div
                key={label}
                className="rounded-control border border-line p-2"
                style={{ backgroundColor: pal.bg, color: ink }}
              >
                <div className="mb-1.5 flex items-center justify-between text-ui-micro-7 opacity-80">
                  <span>{label}</span>
                  <span className="h-2 w-6 rounded-full" style={{ backgroundColor: pal.accent }} />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="h-7 rounded border border-black/10" style={{ backgroundColor: pal.sidebar }} />
                  <div className="col-span-2 flex h-7 items-center px-1.5 rounded border border-black/10" style={{ backgroundColor: pal.surface }}>
                    <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: pal.accent }} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 space-y-4">
            {themeSections.map(({ id, title, defaults, shown, setPalette }) => (
              <div key={id} data-testid={`theme-palette-${id}`}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-ui-caption font-medium text-ink-2">{title}</div>
                  {mode === "custom" && (
                    <Button
                      tone="ghost"
                      size="sm"
                      onClick={() => setPalette({ ...defaults })}
                    >
                      {t("恢复默认", "Reset to Default")}
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {tokenLabels.map(({ key, label }) => {
                    const def = defaults[key];
                    const val = shown[key];
                    const trimmed = val.trim();
                    const valid = HEX_COLOR_RE.test(trimmed);
                    return (
                      <div key={key} className="rounded-control border border-line bg-surface p-2.5">
                        <div className="flex items-center justify-between text-ui-caption text-ink-3">
                          <span>{label}</span>
                          <span className="font-mono">{def}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <input
                            type="color"
                            aria-label={`${title} · ${label}`}
                            disabled={mode === "default"}
                            value={valid ? trimmed.toLowerCase() : def}
                            onChange={(e) => setPalette((p) => ({ ...p, [key]: e.target.value }))}
                            className="size-7 shrink-0 cursor-pointer rounded border border-line bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-60"
                          />
                          <Input
                            value={val}
                            readOnly={mode === "default"}
                            onChange={(e) => setPalette((p) => ({ ...p, [key]: e.target.value }))}
                            placeholder={def}
                            className="font-mono text-ui-caption"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!appearanceChanged || !paletteValid}
              busy={pending === "site-appearance"}
              onClick={() => setConfirmMode("appearance")}
            >
              {t("应用主题与配色", "Apply Theme & Colors")}
            </Button>
          </div>
        </div>
      </div>

      <ReasonDialog
        open={confirmMode !== null}
        title={confirmMode === "locales" ? t("确认更新界面语言", "Confirm UI Language Update") : t("确认更新站点配色", "Confirm Site Colors Update")}
        description={
          confirmMode === "locales"
            ? t("将分别更新主站与管理后台显示的语言切换按钮。", "Updates the visible UI language buttons separately for the public site and admin panel.")
            : t("将立即应用所选的站点颜色配置。", "Applies the selected Default or Custom #RRGGBB color configuration.")
        }
        confirmLabel={t("确认保存", "Confirm Save")}
        busy={pending === "ui-locales" || pending === "site-appearance"}
        onClose={() => setConfirmMode(null)}
        onSubmit={async (reason) => {
          if (confirmMode === "locales") {
            const res = await run("PUT", "/api/admin/settings/ui-locales", { public: nextPublic, admin: nextAdmin, reason }, {
              label: "ui-locales",
              success: t("界面语言设置已更新", "UI language settings updated"),
            });
            if (res !== null) revalidator.revalidate();
            return res !== null;
          }
          const nextAppearance: SiteAppearance = {
            layout,
            mode,
            light: mode === "custom" ? normalizePalette(lightPalette, DEFAULT_LIGHT_PALETTE) : { ...DEFAULT_LIGHT_PALETTE },
            dark: mode === "custom" ? normalizePalette(darkPalette, DEFAULT_DARK_PALETTE) : { ...DEFAULT_DARK_PALETTE },
          };
          const res = await run("PUT", "/api/admin/settings/appearance", {
            ...nextAppearance,
            reason,
          }, {
            label: "site-appearance",
            success: t("站点配色已更新", "Site colors updated"),
          });
          if (res !== null) {
            syncCustomThemeStyle(nextAppearance);
            revalidator.revalidate();
          }
          return res !== null;
        }}
      />
    </Card>
  );
}

export default function SettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  const t = useT();
  const isRu = useUiLocale() === "ru";
  const showQrCard = ABOUT.maker !== null;
  const showTargetsCard = s.targets.length > 0;
  const { NOTIFY_TARGET_LABEL } = adminLabels(t);
  const targetLabel = (target: AdminSettings["targets"][number]) => NOTIFY_TARGET_LABEL[target.key] ?? target.note ?? target.key;
  return (
    <AdminPage title={t("设置", "Settings")} subtitle={t("不改代码即可替换的运营设置。每次修改都写入审计记录。", "Operational settings configurable without code changes. Every change is recorded in the audit log.")}>
      <InterfaceAndThemeCard
        initialPublicLocales={s.uiLocales?.public ?? ["en", "ru", "zh"]}
        initialAdminLocales={s.uiLocales?.admin ?? ["en", "ru", "zh"]}
        initialAppearance={s.appearance ?? { mode: "default", light: { ...DEFAULT_LIGHT_PALETTE }, dark: { ...DEFAULT_DARK_PALETTE } }}
      />
      <div className={`grid gap-5 ${showQrCard && showTargetsCard ? "xl:grid-cols-3" : ""}`}>
        {showQrCard && (
          <Card title={t("关于页二维码", "About page QR codes")} className={showTargetsCard ? "xl:col-span-1" : ""}>
            <div className="space-y-5">
              <QrSlot slot="wechatQr" label={t("微信公众号二维码", "WeChat Official Account QR")} src={s.contact.wechatQr} />
              <QrSlot slot="feishuQr" label={t("飞书群二维码", "Feishu group QR")} src={s.contact.feishuQr} />
            </div>
          </Card>
        )}
        {showTargetsCard && (
          <Card title={t("通知目的地", "Notification destinations")} className={showQrCard ? "xl:col-span-2" : ""} pad={false}>
            <DataTable
              minWidth={false}
              rows={s.targets}
              rowKey={(target) => target.key}
              columns={[
                { key: "k", label: t("目的地", "Destination"), render: (target) => <div><div className="font-medium text-ink">{targetLabel(target)}</div><div className="break-all font-mono text-ui-caption-md text-ink-4">{target.key} · {target.config_ref}</div></div> },
                { key: "e", label: t("状态", "Status"), render: (target) => (target.enabled ? <Badge tone="ok">{t("启用于 {time}", "Enabled at {time}", { time: bj(target.enabled_at) })}</Badge> : <Badge>{t("停用", "Disabled")}</Badge>) },
                { key: "d", label: t("7 天投递", "7d Deliveries"), align: "right", render: (target) => num(target.deliveries_7d) },
                { key: "a", label: "", align: "right", render: (target) => <TargetToggle target={target} label={targetLabel(target)} /> },
              ]}
            />
          </Card>
        )}
        {!showQrCard && !showTargetsCard && (
          <Card title={isRu ? "Сообщество, поддержка и документация" : "Community, Support & Documentation"}>
            <div className="grid gap-3 sm:grid-cols-2">
              {SITE.communityLinks.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start justify-between gap-3 rounded-control border border-line bg-bg px-3.5 py-2.5 transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="min-w-0">
                    <div className="text-ui-body-sm font-semibold text-ink">
                      {isRu ? item.labelRu : item.labelEn}
                    </div>
                    <div className="mt-0.5 text-ui-caption text-ink-3">
                      {isRu ? item.descRu : item.descEn}
                    </div>
                    <div className="mt-1 truncate font-mono text-ui-caption-sm text-ink-4">
                      {item.url}
                    </div>
                  </div>
                  <Badge tone="ok">{isRu ? "Активно" : "Active"}</Badge>
                </a>
              ))}
            </div>
          </Card>
        )}
      </div>
      <Card className="mt-5" title={t("付费请求上限", "Paid request limits")} right={<span>{t("已用：近 1 小时 / 近 24 小时", "Used: last 1h / last 24h")}</span>} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-ui-label">
            <thead>
              <tr className="border-b border-line text-left text-ui-caption text-ink-3">
                <th className="px-3 py-2 font-medium">{t("服务", "Service")}</th>
                <th className="px-3 py-2 font-medium">{t("每分钟", "Per minute")}</th>
                <th className="px-3 py-2 font-medium">{t("每小时", "Per hour")}</th>
                <th className="px-3 py-2 font-medium">{t("每天", "Per day")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("已用", "Used")}</th>
                <th />
              </tr>
            </thead>
            <tbody>{s.budgets.map((b) => <BudgetRow key={`${b.service}-${b.updated_at}`} b={b} />)}</tbody>
          </table>
        </div>
      </Card>
    </AdminPage>
  );
}
