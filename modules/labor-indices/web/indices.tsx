import { useLoaderData } from "react-router";
import { loadOr404 } from "@aihot/web/lib/api.server";
import { L, metaT, useT } from "@aihot/web/lib/i18n";
import { useUiLocale } from "@aihot/web/lib/ui-locale";
import { Link } from "@aihot/web/lib/link";
import { pageMeta } from "@aihot/web/lib/seo";

interface LaborIndexPoint {
  index_slug: string;
  period_date: string;
  value: number;
  delta_7d: number;
  sample_size: number;
  breakdown?: { totalArticles?: number; matchedArticles?: number };
}

interface IndicesResponse {
  indices: Array<{
    slug: string;
    name: string;
    description: string;
    latest: LaborIndexPoint | null;
  }>;
  anchors?: Array<{
    id: string;
    region: string;
    label: string;
    source: string;
    sourceUrl: string;
    value: string | null;
    period: string | null;
  }>;
}

export async function loader() {
  const [idxData, macroRes] = await Promise.all([
    loadOr404<IndicesResponse>("/api/indices"),
    loadOr404<{ anchors: IndicesResponse["anchors"] }>("/api/indices/macro-anchors").catch(() => ({ anchors: [] })),
  ]);
  return { ...idxData, anchors: macroRes.anchors ?? [] };
}

export function meta({ location }: { location: { pathname: string } }) {
  const mt = metaT(location.pathname.startsWith("/en") ? "en" : "zh");
  return pageMeta({
    locale: "en",
    title: mt(L("劳动力市场指数", "Labour Market Indices")),
    description: mt(L(
      "基于已核验劳动力新闻与事实信号计算的 0-100 滚动指数。",
      "Deterministic 0-100 rolling indices computed from verified labour-market publications and fact signals.",
    )),
    path: "/indices",
    image: "/og/indices.png",
  });
}

export default function LaborIndicesPage() {
  const t = useT();
  const isRu = useUiLocale() === "ru";
  const { indices, anchors = [] } = useLoaderData<typeof loader>();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-8">
        <p className="text-ui-caption uppercase tracking-wider text-accent">{t("市场洞察", "Intelligence")}</p>
        <h1 className="mt-1 text-2xl font-semibold text-ink-1">{t("劳动力市场指数", "Labour Market Indices")}</h1>
        <p className="mt-2 text-ui-body text-ink-2">
          {t("基于已核验劳动力新闻与事实信号计算的 0-100 滚动指数。", "Deterministic 0-100 rolling indices computed from verified labour-market publications and fact signals.")}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {indices.map((idx) => {
          const val = idx.latest?.value ?? 0;
          const delta = idx.latest?.delta_7d ?? 0;
          const matched = idx.latest?.breakdown?.matchedArticles;
          const total = idx.latest?.breakdown?.totalArticles ?? idx.latest?.sample_size;
          const level = val >= 8 ? (isRu ? "Повышенный" : "Elevated") : val >= 2.5 ? (isRu ? "Умеренный" : "Moderate") : (isRu ? "Низкий" : "Low");
          const levelCls = val >= 8 ? "border-accent/40 bg-accent-softer text-accent" : val >= 2.5 ? "border-ok/35 bg-ok/10 text-ok" : "border-line bg-surface-2 text-ink-3";
          return (
            <Link
              key={idx.slug}
              to={`/indices/${idx.slug}`}
              className="group rounded-card border border-line bg-surface-1 p-5 transition hover:border-accent/50 hover:bg-surface-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink-1 group-hover:text-accent">{idx.name}</h2>
                  {idx.latest ? (
                    <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-ui-caption font-medium ${levelCls}`}>
                      {level}
                    </span>
                  ) : null}
                </div>
                <span className="font-mono tabular-nums text-xl font-bold text-ink-1">
                  {idx.latest ? val.toFixed(1) : "—"}
                </span>
              </div>
              <p className="mt-2 text-ui-caption text-ink-2">{idx.description}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-ui-caption text-ink-3 tabular-nums">
                <span>
                  {idx.latest
                    ? `${t("7日变化", "7d change")}: ${delta >= 0 ? "+" : ""}${delta.toFixed(1)}`
                    : t("等待首次计算", "Awaiting first snapshot")}
                </span>
                {idx.latest ? (
                  <span>
                    {typeof matched === "number" && total
                      ? `${matched} / ${total} (${((matched / Math.max(1, total)) * 100).toFixed(1)}%)`
                      : `n=${idx.latest.sample_size}`}
                  </span>
                ) : null}
              </div>
            </Link>
          );
        })}
      </div>

      {anchors.length > 0 && (
        <section className="mt-8 rounded-card border border-line bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-ui-body-sm font-semibold text-ink">
              {isRu ? "Официальные макро-якоря (BLS / Eurostat)" : "Official Macro Anchors (BLS / Eurostat)"}
            </h2>
            <span className="text-ui-caption text-ink-4">
              {isRu ? "Внешние открытые API (кэш 6ч)" : "Public statistical APIs (6h cache)"}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {anchors.map((a) => (
              <a
                key={a.id}
                href={a.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-control border border-line-soft bg-bg p-3 transition-colors hover:border-accent/50"
              >
                <div className="flex items-center justify-between text-ui-caption text-ink-3">
                  <span>{a.source} · {a.region}</span>
                  <span>{a.period ?? "—"}</span>
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-ink">
                  {a.value ?? "N/A"}
                </div>
                <div className="mt-0.5 text-ui-caption text-ink-2">{a.label}</div>
              </a>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
