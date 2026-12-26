import { useRef, Suspense } from "react";
import { ADMIN, SITE } from "@aihot/site";
import { Await, data, Outlet, useLocation, useNavigation, type ShouldRevalidateFunction } from "react-router";
import type { Route } from "./+types/layout";
import { RingMark } from "@aihot/site/brand/Logo.tsx";
import { NavigationProgress } from "../../components/shell/Chrome";
import { MoreMenu } from "../../components/shell/MoreMenu";
import { CompactLanguageSwitch, useVisibleUiOptions } from "../../components/shell/LanguageSwitch";
import { VersionStamp } from "../../components/shell/Sidebar";
import { AdminArea } from "../../features/admin/area";
import type { AdminMe, AdminNavCounts } from "@aihot/contracts/admin";
import { Toaster } from "../../features/admin/toast";
import { adminGet } from "../../lib/admin.server";
import { Button } from "../../features/admin/ui";
import { NavLink } from "../../lib/link";
import { useT } from "../../lib/i18n";
import { adminLabels } from "../../features/admin/labels";

interface AdminNavEntry {
  to: string;
  label: string;
  /** The badge: one of the navigation counts. */
  count?: keyof AdminNavCounts;
  tone?: "bad" | "accent";
}

export async function loader({ request }: Route.LoaderArgs) {
  // A site without admin pages (null ADMIN settings) has no admin API behind them either.
  if (!ADMIN) throw data({ message: "not_found" }, { status: 404 });
  const counts = adminGet<AdminNavCounts>(request, "/api/admin/nav-counts").catch((): AdminNavCounts => ({}));
  const me = await adminGet<AdminMe>(request, "/api/admin/me");
  // Reset the badge boundaries so a navigation transition never keeps the old page waiting on them.
  return { me, counts, countsKey: crypto.randomUUID() };
}

// Verify identity and update badges on every navigation/command; badges do not hold up the page.
export const shouldRevalidate: ShouldRevalidateFunction = () => true;

export const meta: Route.MetaFunction = () => [{ title: `${SITE.name} Admin` }, { name: "robots", content: "noindex, nofollow" }];

export const headers: Route.HeadersFunction = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Accel-Buffering": "no" });

const nav = (t: ReturnType<typeof useT>): Array<{ group: string; items: AdminNavEntry[] }> => [
  {
    group: t("内容", "Content"),
    items: [
      { to: "/admin", label: t("系统概览", "Overview") },
      { to: "/admin/content", label: t("内容诊断", "Content Diagnostics") },
      { to: "/admin/sources", label: t("信源", "Sources"), count: "sources", tone: "bad" },
      { to: "/admin/feedback", label: t("反馈", "Feedback"), count: "feedback", tone: "accent" },
    ],
  },
  {
    group: t("系统", "System"),
    items: [
      { to: "/admin/approvals", label: t("审批队列", "Approvals Queue"), count: "approvals", tone: "accent" },
      { to: "/admin/iam/tokens", label: t("服务令牌", "Service Tokens") },
      { to: "/admin/data-api", label: "Data API" },
      { to: "/admin/research-reports", label: "Research Reports" },
      { to: "/admin/runs", label: t("运行", "Runs"), count: "runs", tone: "bad" },
      { to: "/admin/models", label: t("模型与评测", "Models & Eval") },
      { to: "/admin/selectbench", label: "SelectBench" },
      { to: "/admin/settings", label: t("设置", "Settings") },
      { to: "/admin/config", label: t("只读配置", "Read-Only Config") },
      { to: "/admin/audit", label: t("审计记录", "Audit Log") },
    ],
  },
];

type Counts = Pick<Route.ComponentProps["loaderData"], "counts" | "countsKey">;

function NavCount({ counts, countsKey, name, className }: Counts & { name: keyof AdminNavCounts | undefined; className: string }) {
  if (!name) return null;
  return (
    <Suspense key={countsKey} fallback={null}>
      <Await resolve={counts} errorElement={null}>
        {(resolved: AdminNavCounts) => resolved[name] ? <span className={className}>{resolved[name]}</span> : null}
      </Await>
    </Suspense>
  );
}

function NavItem({ to, label, count, counts, countsKey, tone }: AdminNavEntry & Counts) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex items-center justify-between rounded-control px-3 py-[7px] text-ui-label-lg transition-colors ${isActive ? "bg-surface font-medium text-ink shadow-sm ring-1 ring-line" : "text-ink-3 hover:text-ink"}`
      }
    >
      <span>{label}</span>
      <NavCount counts={counts} countsKey={countsKey} name={count} className={`num min-w-5 rounded-full px-1.5 text-center text-ui-caption-sm font-semibold leading-5 ${tone === "bad" ? "bg-hot text-white" : "bg-accent-soft text-accent"}`} />
    </NavLink>
  );
}

export default function AdminLayout(props: Route.ComponentProps) {
  return <AdminArea><AdminLayoutPage {...props} /></AdminArea>;
}

function AdminLayoutPage({ loaderData }: Route.ComponentProps) {
  const { me, counts, countsKey } = loaderData;
  const navigation = useNavigation();
  const location = useLocation();
  const t = useT();
  const { formatActorName } = adminLabels(t);
  const footerRef = useRef<HTMLDivElement>(null);
  const mobileAnchorRef = useRef<HTMLDivElement>(null);
  const actorName = formatActorName(me.name);
  const groups = nav(t);
  const flat = groups.flatMap((g) => g.items);
  return (
    <div className="flex min-h-dvh bg-bg">
      <NavigationProgress active={navigation.state === "loading"} />
      <aside className="sticky top-0 hidden h-dvh w-[216px] shrink-0 flex-col border-r border-line bg-bg-sunk/50 px-3 py-4 lg:flex">
        <a href="/" className="mb-5 flex items-center gap-2 px-2">
          <RingMark className="size-6 text-accent" />
          <span className="text-ui-body font-semibold tracking-tight text-ink">{`${SITE.name} ${t("后台", "Admin")}`}</span>
        </a>
        <nav className="scrollbar-thin flex-1 space-y-4 overflow-y-auto">
          {groups.map((g) => (
            <div key={g.group}>
              <div className="mb-1 px-3 text-ui-caption-md font-medium tracking-wide text-ink-4">{g.group}</div>
              <div className="space-y-0.5">
                {g.items.map((i) => (
                  <NavItem key={i.to} {...i} counts={counts} countsKey={countsKey} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div ref={footerRef} className="mt-3 space-y-2 border-t border-line px-2 pt-3 text-ui-caption-lg text-ink-3">
          <MoreMenu anchor={() => footerRef.current} className="w-full" />
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{actorName}</span>
            {me.dev && <span className="rounded-mark bg-amber/15 px-1.5 text-ui-caption-sm font-medium text-amber">{t("开发", "Dev")}</span>}
          </div>
          <form method="post" action="/api/auth/logout">
            <Button type="submit" tone="ghost" size="sm">{t("退出登录", "Sign out")}</Button>
          </form>
          <div className="pt-1">
            <VersionStamp showUpdate />
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur lg:hidden">
          <div ref={mobileAnchorRef} className="flex items-center gap-2 px-4 pt-3">
            <RingMark className="size-5 text-accent" />
            <span className="text-ui-body-sm font-semibold text-ink">{`${SITE.name} ${t("后台", "Admin")}`}</span>
            {me.dev && <span className="rounded-mark bg-amber/15 px-1.5 text-ui-caption-sm font-medium text-amber">{t("开发", "Dev")}</span>}
            <div className="ml-auto">
              <MoreMenu anchor={() => mobileAnchorRef.current} className="px-3" />
            </div>
          </div>
          <nav className="scrollbar-none flex gap-1 overflow-x-auto px-3 py-2">
            {flat.map((i) => {
              const active = location.pathname === i.to || location.pathname.startsWith(`${i.to}/`);
              return (
                <NavLink key={i.to} to={i.to} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-ui-label ${active ? "bg-ink text-bg" : "text-ink-3"}`}>
                  {i.label}
                  <NavCount counts={counts} countsKey={countsKey} name={i.count} className="num ml-1 text-ui-caption-sm opacity-70" />
                </NavLink>
              );
            })}
          </nav>
        </div>
        <AdminLanguageBar />
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}

function AdminLanguageBar() {
  const options = useVisibleUiOptions();
  if (options.length <= 1) return null;
  return (
    <div className="flex justify-end px-4 pt-3 lg:px-6 lg:pt-4" data-testid="admin-lang-bar">
      <CompactLanguageSwitch />
    </div>
  );
}
