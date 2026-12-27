import { SITE } from "@aihot/site";
import { useLoaderData } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { pageMeta } from "@aihot/web/lib/seo";

interface PlansResponse {
  plans: Array<{ slug: string; name: string; rate_limit_rpm: number; monthly_quota: number; allowed_endpoints: string[] }>;
}

export async function loader() {
  return loadOr404<PlansResponse>("/api/data/v1/plans");
}

export function meta({ location }: { location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  return pageMeta({
    locale: "en",
    title: mt(L("数据接口", "Data API")),
    description: mt(L(
      "通过认证的 JSON 接口获取标准化劳动力市场信号、指数与国家洞察。",
      "Normalized labour-market signals, indices, and country intelligence over authenticated JSON endpoints.",
    )),
    path: "/developers",
  });
}

export default function DevelopersPage() {
  const t = useT();
  const { plans } = useLoaderData<typeof loader>();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-8">
        <p className="text-ui-caption uppercase tracking-wider text-accent">{t("市场洞察", "Intelligence")}</p>
        <h1 className="mt-1 text-2xl font-semibold text-ink-1">{t("LabourLens 数据接口", "LabourLens Data API")}</h1>
        <p className="mt-2 text-ui-body text-ink-2">
          {t("通过认证的 JSON 接口获取标准化劳动力市场信号、指数与国家洞察。", "Normalized labour-market signals, indices, and country intelligence over authenticated JSON endpoints.")}
        </p>
      </header>

      <section className="mb-6 rounded-card border border-line bg-surface-1 p-5">
        <h2 className="text-base font-semibold text-ink-1">{t("认证方式", "Authentication")}</h2>
        <p className="mt-2 text-ui-caption text-ink-2">
          {t("在请求头中携带有效的服务令牌：Authorization: Bearer <token>", "Pass an active service token in the Authorization: Bearer <token> header.")}
        </p>
        <p className="mt-1 text-ui-caption text-ink-3">
          {t("每个响应均包含 X-RateLimit-* 限流与月度配额头；超出配额将返回 HTTP 429 与 Retry-After。", "All authenticated responses include X-RateLimit-* RPM and monthly quota headers; exceeding limits returns HTTP 429 with Retry-After.")}
        </p>
        <p className="mt-3 text-ui-caption">
          <a
            href={`${SITE.docsUrl}/developers/data-api`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            {t("查看完整 Data API 文档", "Read full Data API docs")} →
          </a>
        </p>
      </section>

      <section className="mb-6 rounded-card border border-line bg-surface-1 p-5">
        <h2 className="mb-3 text-base font-semibold text-ink-1">{t("可用端点", "Available Endpoints")}</h2>
        <ul className="space-y-2 font-mono text-ui-caption text-ink-2">
          <li>GET /api/data/v1/signals?limit=25&amp;category=ai-models</li>
          <li>GET /api/data/v1/indices</li>
          <li>GET /api/data/v1/countries</li>
          <li>GET /api/data/v1/usage</li>
        </ul>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {plans.map((p) => (
          <div key={p.slug} className="rounded-card border border-line bg-surface-1 p-5">
            <h3 className="text-base font-semibold text-ink-1">{p.name}</h3>
            <div className="mt-2 text-ui-caption text-ink-3">
              {p.rate_limit_rpm} {t("次/分钟", "req/min")} · {p.monthly_quota.toLocaleString()} {t("次/月", "req/mo")}
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
