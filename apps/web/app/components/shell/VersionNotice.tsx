import { useEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n";

const POSITION_KEY = "labourlens-update-position";

/**
 * Adapted from skynet2000/dachang-observer VersionNotice pattern:
 * Probes /api/health for a newer commit/release and offers a safe reload
 * without interrupting active form input or losing scroll position.
 */
export function VersionNotice() {
  const t = useT();
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const initialVersion = useRef<string | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(POSITION_KEY) ?? "null") as { path?: string; y?: number } | null;
      sessionStorage.removeItem(POSITION_KEY);
      if (saved?.path === location.pathname + location.search + location.hash && typeof saved.y === "number" && Number.isFinite(saved.y)) {
        requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, saved.y!)));
      }
    } catch {
      // Optional scroll restoration only.
    }

    const controller = new AbortController();
    let checking = false;
    let checkedAt = 0;

    const check = async () => {
      if (document.visibilityState === "hidden" || checking || Date.now() - checkedAt < 60_000) return;
      checking = true;
      checkedAt = Date.now();
      try {
        const res = await fetch("/api/health", {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!res.ok) return;
        const body = (await res.json()) as { ok?: boolean; commit?: string; release?: string };
        if (controller.signal.aborted || body.ok !== true) return;
        const version = typeof body.commit === "string" && body.commit && body.commit !== "unknown"
          ? body.commit
          : typeof body.release === "string" && body.release && body.release !== "dev"
            ? body.release
            : null;
        if (!version) return;
        if (initialVersion.current === null) {
          initialVersion.current = version;
          return;
        }
        if (version !== initialVersion.current) {
          setLatest(version);
        }
      } catch {
        // Transient probe failure does not indicate a new deployment.
      } finally {
        checking = false;
      }
    };

    const onInput = (event: Event) => {
      if (event.target instanceof HTMLElement && event.target.matches("textarea, select, input:not([type=search]):not([type=button]):not([type=submit])")) {
        dirty.current = true;
      }
    };

    void check();
    const timer = setInterval(check, 5 * 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    document.addEventListener("input", onInput, true);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      document.removeEventListener("input", onInput, true);
    };
  }, []);

  if (!latest || latest === dismissed) return null;

  const refresh = () => {
    if (dirty.current && !window.confirm(t("页面有未提交的输入，确定刷新吗？", "You have unsaved input on this page. Reload now?"))) return;
    try {
      sessionStorage.setItem(POSITION_KEY, JSON.stringify({ path: location.pathname + location.search + location.hash, y: window.scrollY }));
    } catch {
      // Optional reading-position recovery.
    }
    window.location.reload();
  };

  return (
    <aside
      role="status"
      className="fixed bottom-24 right-3 z-50 flex max-w-[calc(100vw-24px)] items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-ui-body-sm text-ink shadow-lg lg:bottom-5 lg:right-5"
    >
      <span>{t("网站已更新", "New version available")}</span>
      <button type="button" onClick={refresh} className="font-semibold text-accent hover:underline">
        {t("刷新查看", "Reload")}
      </button>
      <button type="button" onClick={() => setDismissed(latest)} className="text-ui-caption text-ink-3 hover:text-ink">
        {t("稍后", "Later")}
      </button>
    </aside>
  );
}
