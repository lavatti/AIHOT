import { SITE } from "@aihot/site";
import type { Route } from "./+types/config";
import type { AdminConfigSnapshot } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { AdminPage, Card, DataTable, KV } from "../../features/admin/ui";
import { useT } from "../../lib/i18n";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminConfigSnapshot>(request, "/api/admin/config");
}

export const meta: Route.MetaFunction = () => [{ title: `Config · ${SITE.name} Admin` }];

export default function ConfigPage({ loaderData }: Route.ComponentProps) {
  const t = useT();
  const c = loaderData;
  return (
    <AdminPage
      title={t("只读配置", "Read-Only Config")}
      subtitle={t("当前站点参数、分类、主题与精选阈值（Stage 2A 只读）。", "Active site parameters, categories, topics, and selection thresholds (Stage 2A read-only).")}
    >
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
    </AdminPage>
  );
}
