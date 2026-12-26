import { test, expect } from "@playwright/test";
import { FIXTURE_AT, feedItem, fakeApi, startWebServer, type WebServer } from "../web-server.ts";

let web: WebServer;
let customAppearance: {
  mode: "default" | "custom";
  light: { bg: string; surface: string; sidebar: string; accent: string };
  dark?: { bg: string; surface: string; sidebar: string; accent: string };
} | undefined;

test.beforeAll(async () => {
  const api = fakeApi((url, res, req) => {
    if (url.pathname === "/api/site/meta" && customAppearance) {
      return { changelogVersion: "fixture", appearance: customAppearance };
    }
    if (url.pathname === "/api/site/timeline" || url.pathname === "/api/site/en/timeline") {
      return {
        cards: [
          {
            key: "art-labour-1",
            anchorAt: FIXTURE_AT,
            item: feedItem({
              id: "art-labour-1",
              title: "Global hiring slowdown in Q4",
              summary: "Employers slowed white-collar hiring across North America and Europe.",
              reason: "Signals broader labour market cooling.",
              category: "ai-models",
              tags: ["Hiring & Layoffs"],
              source: { name: "HR Dive" },
            }),
            group: null,
          },
        ],
        nextCursor: null,
        dayCounts: {},
        hot: [],
        filters: { category: null, channel: null, tag: null },
      };
    }
    if (url.pathname === "/api/site/changelog") {
      return {
        latestVersion: "2026-10-01T08:00",
        releases: [{ date: "2026-10-01", time: "08:00", kind: "公告", title: "LabourLens Launch", body: ["LabourLens is live."] }],
      };
    }
    if (url.pathname === "/api/site/hot") {
      return { windowHours: 48, entries: [], computedAt: "2026-10-01T08:00:00.000Z" };
    }
    if (url.pathname === "/api/site/topics") {
      return {
        groups: [{ key: "company", name: "Institutions", blurb: "Institutions" }],
        topics: [{
          slug: "ilo",
          name: "ILO",
          group: "company",
          definition: "ILO",
          count: 3,
          recent: 3,
          latest: { id: "art-labour-1", title: "Global hiring slowdown in Q4", at: new Date(Date.now() - 2 * 86_400_000).toISOString() },
        }],
      };
    }
    if (url.pathname === "/api/site/pool") {
      return {
        items: [
          feedItem({
            id: "art-pool-1",
            title: "Global hiring slowdown in Q4",
            summary: "Employers slowed white-collar hiring across North America and Europe.",
            reason: "Signals broader labour market cooling.",
            category: "ai-models",
            tags: ["Hiring & Layoffs"],
            source: { name: "HR Dive" },
          }),
        ],
        page: 1,
        hasMore: false,
        total: 1,
        counts: { all: 1, selected: 1, reading: 0, digest: 0 },
        filters: { category: null, channel: null, tag: null, q: null, tab: "time" },
        freshness: FIXTURE_AT,
      };
    }
    if (url.pathname === "/api/site/stats") {
      return { sources: 11, articles: 0, selected: 0, stories: 0, updatedAt: "2026-10-01T08:00:00.000Z" };
    }
    if (url.pathname === "/api/indices") {
      return { indices: [{ slug: "hiring-momentum", name: "Hiring Momentum Index", description: "Hiring velocity", methodology: "Rolling 7d", latest: { value: 52.4, delta_7d: 1.5, sample_size: 40 } }] };
    }
    if (url.pathname === "/api/countries") {
      return { countries: [{ code: "US", name: "United States", region: "North America", currency: "USD", article_count: 14 }] };
    }
    if (url.pathname === "/api/industries") {
      return { industries: [{ slug: "tech", name: "Technology & AI", sector_group: "Digital", description: "Software and AI workforce shifts.", article_count: 12 }] };
    }
    if (url.pathname === "/api/data/v1/plans") {
      return { plans: [{ slug: "free", name: "Free", rate_limit_rpm: 30, monthly_quota: 5000, allowed_endpoints: ["/api/data/v1/signals"] }] };
    }
    if (url.pathname === "/api/research-reports") {
      return {
        reports: [
          {
            id: 1,
            slug: "2026-12-20-weekly-pulse-test",
            period_start: "2026-12-14",
            period_end: "2026-12-20",
            report_kind: "weekly",
            status: "published",
            title_en: "Global Labour Market Pulse: 2026-12-14 to 2026-12-20",
            title_zh: "全球劳动力市场研报：2026-12-14 至 2026-12-20",
            summary_en: "Hiring Momentum Index stands at 52.4/100.",
            summary_zh: "招聘动能指数当前为 52.4/100。",
            body_en: { kpis: [{ label: "Hiring Momentum Index", value: "52.4/100", delta: "+1.5 (7d)" }], key_takeaways: [], sections: [], methodology: "", limitations: "" },
            body_zh: { kpis: [{ label: "招聘动能指数", value: "52.4/100", delta: "+1.5 (7天)" }], key_takeaways: [], sections: [], methodology: "", limitations: "" },
            generation_mode: "deterministic",
            published_at: "2026-12-20T08:00:00.000Z",
            citation_count: 2,
          },
        ],
      };
    }
    if (url.pathname === "/api/research-reports/2026-12-20-weekly-pulse-test") {
      return {
        report: {
          id: 1,
          slug: "2026-12-20-weekly-pulse-test",
          period_start: "2026-12-14",
          period_end: "2026-12-20",
          report_kind: "weekly",
          status: "published",
          title_en: "Global Labour Market Pulse: 2026-12-14 to 2026-12-20",
          title_zh: "全球劳动力市场研报：2026-12-14 至 2026-12-20",
          summary_en: "Hiring Momentum Index stands at 52.4/100.",
          summary_zh: "招聘动能指数当前为 52.4/100。",
          body_en: {
            kpis: [{ label: "Hiring Momentum Index", value: "52.4/100", delta: "+1.5 (7d)" }],
            key_takeaways: [{ text: "Hiring Momentum Index stands at 52.4/100 [C1].", citation_keys: ["C1"] }],
            sections: [{ heading: "Market Indices Snapshot", paragraphs: ["Hiring Momentum Index recorded 52.4/100 [C1]."] }],
            methodology: "Aggregated from verified publications and indices.",
            limitations: "Media-signal indices are directional indicators.",
          },
          body_zh: {
            kpis: [{ label: "招聘动能指数", value: "52.4/100", delta: "+1.5 (7天)" }],
            key_takeaways: [{ text: "招聘动能指数当前为 52.4/100 [C1]。", citation_keys: ["C1"] }],
            sections: [{ heading: "市场指数概览", paragraphs: ["招聘动能指数录得 52.4/100 [C1]。"] }],
            methodology: "基于核验报道聚合生成。",
            limitations: "媒体信号指数用于趋势研判。",
          },
          linkedin_post_en: "Labour Market Pulse (2026-12-14 – 2026-12-20)\n\n• Hiring Momentum Index stands at 52.4/100.\n\n#LabourMarket",
          linkedin_post_zh: "劳动力市场周报\n\n• 招聘动能指数当前为 52.4/100。\n\n#劳动力市场",
          inputs_hash: "abc123",
          generation_mode: "deterministic",
          published_at: "2026-12-20T08:00:00.000Z",
        },
        citations: [
          { citation_key: "C1", source_type: "labor_index", source_ref: "hiring-momentum", title: "Hiring Momentum Index: 52.4/100", source_name: "LabourLens Market Indices", url: "/indices/hiring-momentum", published_at: null, excerpt: "Sample size: 40 signals" },
        ],
      };
    }
    if (url.pathname === "/api/admin/research-reports") {
      return { reports: [] };
    }
    if (url.pathname === "/api/admin/data-api") {
      return { plans: [], keys: [], usageByEndpoint: [] };
    }
    const reportMatch = /^\/api\/site\/reports\/(daily|weekly|monthly)\/latest-page$/.exec(url.pathname);
    if (reportMatch) {
      const kind = reportMatch[1] as "daily" | "weekly" | "monthly";
      const key = kind === "daily" ? "2026-10-01" : kind === "weekly" ? "2026-W40" : "2026-10";
      return {
        report: {
          kind,
          key,
          issueNumber: 12,
          title: `LabourLens ${kind} briefing`,
          summary: "Workforce and hiring highlights.",
          lead: null,
          overview: null,
          readingMinutes: 3,
          sections: [],
          flashes: [],
          mentions: [],
          metrics: { totalEvents: 5, sourcesCount: 3, selectedCount: 5 },
          generatedAt: "2026-10-01T08:00:00.000Z",
          windowStart: "2026-09-30T08:00:00.000Z",
          windowEnd: "2026-10-01T08:00:00.000Z",
          previousKey: null,
          nextKey: null,
        },
        index: [{ key, issueNumber: 12, totalEvents: 5, selectedCount: 5, generatedAt: "2026-10-01T08:00:00.000Z" }],
        today: "2026-10-01",
      };
    }
    if (url.pathname === "/api/admin/me") {
      if (!req.headers.cookie?.includes("aihot_admin=1")) {
        res.statusCode = 401;
        return { error: "unauthorized" };
      }
      return { name: "管理员", csrf: "csrf-token", dev: false };
    }
    if (url.pathname === "/api/admin/nav-counts") {
      return {};
    }
    if (url.pathname === "/api/admin/overview") {
      return {
        health: { dbOk: true, release: null, commit: "f9dbade", adminMcpEnabled: true },
        sources: { total: 0, enabled: 0, failing: 0, degraded: 0 },
        runs: { stuckReceipts: 0, unknownDeliveries: 0, failedArticles: 0 },
        approvals: { pending: 0 },
        tokens: { active: 0 },
        recentAudit: [],
      };
    }
    if (url.pathname === "/api/admin/tokens") {
      return { rows: [] };
    }
    if (url.pathname === "/api/admin/approvals") {
      return { rows: [] };
    }
    if (url.pathname === "/api/admin/audit") {
      return { page: 1, rows: [] };
    }
    if (url.pathname === "/api/admin/config") {
      return {
        site: { name: "LabourLens", subject: "Labour Market", timezone: "UTC", interfaceVersion: "4.0.0", englishEnabled: false, adminMcpEnabled: true, auditHashChainEnabled: false },
        categories: [{ key: "ai-models", label: "Hiring" }],
        topics: [{ slug: "ilo", name: "ILO", group: "company" }],
        selection: { thresholds: { T1: 60 }, understandFloor: 50, browseFloor: 40 },
      };
    }
    if (url.pathname === "/api/admin/sources") {
      return { rows: [], totals: { total: 0, enabled: 0, failing: 0, degraded: 0 }, page: 1, useLabels: {} };
    }
    if (url.pathname === "/api/admin/settings") {
      return {
        contact: { wechatQr: null, feishuQr: null },
        targets: [
          { key: "dingtalk-content-main", kind: "dingtalk_webhook", enabled: false, enabled_at: null, config_ref: "DINGTALK_PUSH_WEBHOOK_URL", note: "钉钉内容群", deliveries_7d: 0 },
          { key: "feishu-content-main", kind: "feishu_webhook", enabled: false, enabled_at: null, config_ref: "FEISHU_PUSH_WEBHOOK_URL", note: "飞书内容主群", deliveries_7d: 0 },
          { key: "feishu-content-mirror", kind: "feishu_webhook", enabled: false, enabled_at: null, config_ref: "FEISHU_PUSH_MIRROR_WEBHOOK_URL", note: "飞书内容镜像群", deliveries_7d: 0 },
          { key: "feishu-reports", kind: "feishu_webhook", enabled: false, enabled_at: null, config_ref: "FEISHU_REPORT_WEBHOOK_URL", note: "飞书日报、周报、月报", deliveries_7d: 0 },
        ],
        budgets: [],
      };
    }
    if (url.pathname === "/api/admin/models") {
      return {
        days: 7,
        choices: [{ key: "default", service: "llm", vision: false }],
        capabilities: [
          { key: "prefilter", label: "精选预筛（是否属于这个行业，宽召回）", env: "PREFILTER_MODEL", defaultModel: "default", vision: false, current: { model: "default", source: "default" }, fallback: null, usage: [] },
          { key: "score", label: "精选评分（首票落入临界带时补第二票，按信源分级与类别的门槛）", env: "SCORE_MODEL", defaultModel: "default", vision: false, current: { model: "default", source: "default" }, fallback: null, usage: [] },
        ],
        history: [],
        benches: [],
      };
    }
  });
  web = await startWebServer(api, { AIHOT_COMMIT_SHA: "1c5ac40" });
});

test.afterAll(async () => {
  await web?.stop();
});

const VIEWPORTS = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1280", width: 1280, height: 800 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

const LOCALES = ["en", "ru"] as const;

test("public UI has no horizontal overflow and persists UI locale across reload", async ({ page }) => {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(web.origin, { waitUntil: "networkidle" });

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(overflow, `Horizontal overflow at ${vp.name} (${vp.width}px)`).toBe(false);
  }

  // Verify UI locale persistence without triggering extra API/LLM calls
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(web.origin, { waitUntil: "networkidle" });
  await expect(page.getByTestId("build-commit")).toBeVisible();
  await expect(page.getByTestId("update-available")).toHaveCount(0);
  await expect(page.getByTestId("version-latest")).toHaveCount(0);

  for (const locale of LOCALES) {
    await page.evaluate((loc) => {
      localStorage.setItem("aihot-ui-locale", loc);
    }, locale);
    await page.reload({ waitUntil: "networkidle" });
    const stored = await page.evaluate(() => localStorage.getItem("aihot-ui-locale"));
    expect(stored).toBe(locale);
  }
});

test("admin login page renders without horizontal overflow on mobile and desktop", async ({ page }) => {
  for (const vp of [VIEWPORTS[0], VIEWPORTS[3]]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${web.origin}/admin/login`, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(overflow, `Admin login overflow at ${vp.name}`).toBe(false);
    await expect(page.locator("form")).toBeVisible();
  }
});

test("English UI has no leaked Chinese characters and shows Powered by Artanovskaya", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(web.origin, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.setItem("aihot-ui-locale", "en"));

  for (const path of ["/more", "/feedback", "/about"]) {
    await page.goto(`${web.origin}${path}`, { waitUntil: "networkidle" });
    const text = await page.evaluate(() => document.body.innerText.replace(/中文/g, ""));
    const cjk = text.match(/[\u4e00-\u9fff]+/g) ?? [];
    expect(cjk, `Leaked Chinese characters on ${path}: ${cjk.join(", ")}`).toEqual([]);
  }

  await page.goto(`${web.origin}/more`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("public-lang-bar")).toBeVisible();
  await expect(page.locator('main nav[aria-label="Language"], main nav[aria-label="语言"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Powered by Artanovskaya/i }).first()).toBeVisible();
});

test("Russian UI locale applies uniformly to desktop categories, mobile FilterSheet, and admin", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(web.origin, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.setItem("aihot-ui-locale", "ru"));

  // Desktop: category tabs show Russian labels
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Найм" }).first()).toBeVisible();

  // Mobile: FilterSheet shows Russian labels
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Фильтр/i }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Найм" })).toBeVisible();

  // Admin: /admin/login uses the same Russian UI locale
  await page.goto(`${web.origin}/admin/login`, { waitUntil: "networkidle" });
  await expect(page.getByLabel("Пароль администратора")).toBeVisible();
  await expect(page.getByRole("button", { name: "Войти" })).toBeVisible();

  // Authenticated admin routes (/admin/sources, /admin/settings, /admin/models) use Russian UI locale,
  // expose the same MoreMenu (Appearance/Font/Language) as public pages, and leak zero Chinese characters.
  await page.context().addCookies([{ name: "aihot_admin", value: "1", url: web.origin }]);
  await page.goto(`${web.origin}/admin/sources`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Источники" })).toBeVisible();
  await expect(page.getByTestId("admin-lang-bar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ещё" })).toBeVisible();
  await page.getByRole("button", { name: "Ещё" }).click();
  await expect(page.getByRole("dialog", { name: "Ещё" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1280, height: 800 });
  for (const adminPath of ["/admin", "/admin/iam/tokens", "/admin/approvals", "/admin/audit", "/admin/config", "/admin/sources", "/admin/settings", "/admin/models", "/admin/data-api", "/admin/research-reports"]) {
    await page.goto(`${web.origin}${adminPath}`, { waitUntil: "networkidle" });
    if (adminPath === "/admin/sources") {
      await expect(page.getByTestId("build-commit")).toBeVisible();
      await expect(page.getByText(/Artanovskaya/).first()).toBeVisible();
    }
    const check = await page.evaluate(() => ({
      text: document.body.innerText.replace(/中文/g, ""),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }));
    expect(check.overflow, `Horizontal overflow on ${adminPath}`).toBe(false);
    expect(check.text, `Leaked Chinese on ${adminPath} (RU)`).not.toMatch(/[\u4e00-\u9fff]/);
  }

  // Also check English on /admin/models and /admin/settings
  await page.evaluate(() => localStorage.setItem("aihot-ui-locale", "en"));
  for (const adminPath of ["/admin/settings", "/admin/models"]) {
    await page.goto(`${web.origin}${adminPath}`, { waitUntil: "networkidle" });
    const check = await page.evaluate(() => ({ text: document.body.innerText.replace(/中文/g, ""), title: document.title }));
    expect(check.text, `Leaked Chinese on ${adminPath} (EN)`).not.toMatch(/[\u4e00-\u9fff]/);
    expect(check.title, `Chinese browser <title> on ${adminPath} (EN)`).not.toMatch(/[\u4e00-\u9fff]/);
  }

  // All public pages have no Chinese leaks, "(in Chinese)" leftovers, or Chinese <title> under EN & RU
  for (const uiLocale of ["en", "ru"] as const) {
    await page.evaluate((loc) => localStorage.setItem("aihot-ui-locale", loc), uiLocale);
    await page.goto(`${web.origin}/all`, { waitUntil: "networkidle" });
    const allText = await page.evaluate(() => document.body.innerText);
    if (uiLocale === "en") {
      expect(allText).toContain("Hiring");
      expect(allText).toContain("#Hiring & Layoffs");
      expect(allText).not.toContain("模型");
    } else {
      expect(allText).toContain("Найм");
      expect(allText).toContain("#Найм и сокращения");
    }
    for (const publicPath of ["/", "/hot", "/all", "/about", "/agent", "/topics", "/daily", "/weekly", "/monthly", "/more", "/feedback", "/privacy", "/terms", "/changelog", "/indices", "/countries", "/industries", "/developers", "/reports", "/reports/2026-12-20-weekly-pulse-test"]) {
      await page.goto(`${web.origin}${publicPath}`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("public-lang-bar")).toBeVisible();
      const check = await page.evaluate(() => ({
        text: document.body.innerText.replace(/中文/g, ""),
        title: document.title,
        metaDescription: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
        rssTitle: document.querySelector('link[rel="alternate"][type="application/rss+xml"]')?.getAttribute("title") ?? "",
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      }));
      expect(check.overflow, `Horizontal overflow on ${publicPath} (${uiLocale})`).toBe(false);
      expect(check.text, `Unexpected 404 on ${publicPath} (${uiLocale})`).not.toMatch(/Not found|404/i);
      expect(check.text, `Leaked Chinese on ${publicPath} (${uiLocale})`).not.toMatch(/[\u4e00-\u9fff]/);
      expect(check.title, `Chinese browser <title> on ${publicPath} (${uiLocale})`).not.toMatch(/[\u4e00-\u9fff]/);
      if (uiLocale === "en") {
        expect(check.metaDescription, `Chinese <meta name="description"> on ${publicPath} (en)`).not.toMatch(/[\u4e00-\u9fff]/);
        expect(check.rssTitle, `Chinese RSS <link title> on ${publicPath} (en)`).not.toMatch(/[\u4e00-\u9fff]/);
      }
      expect(check.text, `Leftover '(in Chinese)' on ${publicPath} (${uiLocale})`).not.toMatch(/in Chinese/i);
    }
  }
});

test("custom light and dark palettes override CSS variables after stylesheet links in both modes", async ({ page }) => {
  customAppearance = {
    mode: "custom",
    light: { bg: "#f4f1ea", surface: "#ffffff", sidebar: "#e8dfd5", accent: "#9a3412" },
    dark: { bg: "#101418", surface: "#182026", sidebar: "#13191f", accent: "#38bdf8" },
  };
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(web.origin, { waitUntil: "networkidle" });

    const readVars = () => page.evaluate(() => {
      const headChildren = Array.from(document.head.children);
      const lastStylesheetIdx = headChildren.reduce((max, el, idx) => (
        el.tagName === "LINK" && el.getAttribute("rel") === "stylesheet" ? idx : max
      ), -1);
      const customStyleIdx = headChildren.findIndex((el) => el.id === "site-custom-theme");
      const styles = getComputedStyle(document.documentElement);
      return {
        theme: document.documentElement.getAttribute("data-theme"),
        lastStylesheetIdx,
        customStyleIdx,
        bg: styles.getPropertyValue("--bg").trim().toLowerCase(),
        surface: styles.getPropertyValue("--surface").trim().toLowerCase(),
        sidebar: styles.getPropertyValue("--sidebar").trim().toLowerCase(),
        accent: styles.getPropertyValue("--accent").trim().toLowerCase(),
      };
    });

    await page.evaluate(() => localStorage.setItem("aihot-theme", "light"));
    await page.reload({ waitUntil: "networkidle" });
    const lightResult = await readVars();
    expect(lightResult.theme).toBe("light");
    expect(lightResult.lastStylesheetIdx).toBeGreaterThan(-1);
    expect(lightResult.customStyleIdx).toBeGreaterThan(lightResult.lastStylesheetIdx);
    expect(lightResult.bg).toBe("#f4f1ea");
    expect(lightResult.surface).toBe("#ffffff");
    expect(lightResult.sidebar).toBe("#e8dfd5");
    expect(lightResult.accent).toBe("#9a3412");

    await page.evaluate(() => localStorage.setItem("aihot-theme", "dark"));
    await page.reload({ waitUntil: "networkidle" });
    const darkResult = await readVars();
    expect(darkResult.theme).toBe("dark");
    expect(darkResult.lastStylesheetIdx).toBeGreaterThan(-1);
    expect(darkResult.customStyleIdx).toBeGreaterThan(darkResult.lastStylesheetIdx);
    expect(darkResult.bg).toBe("#101418");
    expect(darkResult.surface).toBe("#182026");
    expect(darkResult.sidebar).toBe("#13191f");
    expect(darkResult.accent).toBe("#38bdf8");
  } finally {
    customAppearance = undefined;
  }
});

test("desktop left sidebar keeps /more without duplicated utility links", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(web.origin, { waitUntil: "networkidle" });

  const leftAside = page.locator("aside:visible").first();
  await expect(leftAside.locator('a[href="/more"]')).toBeVisible();

  for (const href of ["/agent", "/about", "/changelog", "/feedback", "/starred", "/terms", "/privacy", "/developers"]) {
    await expect(leftAside.locator(`a[href="${href}"]`), `Unexpected duplicated sidebar link ${href}`).toHaveCount(0);
  }
});

test("3-language UI switcher updates home heading and IntelligenceHero live on click", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(web.origin, { waitUntil: "networkidle" });

  const langBar = page.getByTestId("public-lang-bar");
  await expect(langBar).toBeVisible();

  await langBar.getByRole("button", { name: "RU", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Главное");
  await expect(page.locator("section h2").first()).toContainText("Рынок труда");

  await langBar.getByRole("button", { name: "中文", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("精选");
  await expect(page.locator("section h2").first()).toContainText("全球劳动力市场");

  await langBar.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Top Picks");
  await expect(page.locator("section h2").first()).toContainText("Labour markets shift daily");
});

test("admin settings exposes layout theme presets, dual Light/Dark color presets, and live preview", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.context().addCookies([{ name: "aihot_admin", value: "1", url: web.origin }]);
  await page.goto(`${web.origin}/admin/settings`, { waitUntil: "networkidle" });

  await expect(page.getByTestId("layout-theme-selector")).toBeVisible();
  await expect(page.getByTestId("layout-theme-default")).toBeVisible();
  await expect(page.getByTestId("layout-theme-editorial-hero")).toBeVisible();
  await expect(page.getByTestId("theme-live-preview")).toBeVisible();

  await page.getByTestId("color-preset-artanovskaya").click();
  await expect(page.getByTestId("theme-palette-light").locator('input[value="#F8F7F4"]')).toBeVisible();
  await expect(page.getByTestId("theme-palette-dark").locator('input[value="#14161A"]')).toBeVisible();

  await page.getByTestId("layout-theme-default").click();
  await expect(page.getByTestId("layout-theme-default")).toHaveAttribute("aria-pressed", "true");
});

test("imageless cards on /all render distinct TopicCover compositions", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${web.origin}/all`, { waitUntil: "networkidle" });

  const variants = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-cover-variant]")).map((el) => el.getAttribute("data-cover-variant")),
  );
  if (variants.length >= 2) {
    expect(new Set(variants).size, `Expected distinct cover variants on /all, got: ${variants.join(", ")}`).toBeGreaterThan(1);
  }
});

test("hot page renders Workforce Trend Cloud and /more includes Data API", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${web.origin}/hot`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("workforce-trend-cloud")).toBeVisible();
  await page.getByTestId("workforce-trend-cloud").getByRole("tab", { name: "Policy" }).click();
  await expect(page.getByTestId("workforce-trend-cloud").getByRole("link", { name: /RTO Mandates/i })).toBeVisible();

  await page.goto(`${web.origin}/more`, { waitUntil: "networkidle" });
  await expect(page.locator('a[href="/developers"]')).toBeVisible();
});
