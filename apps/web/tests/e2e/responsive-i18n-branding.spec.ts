import { test, expect } from "@playwright/test";
import { fakeApi, startWebServer, type WebServer } from "../web-server.ts";

let web: WebServer;

test.beforeAll(async () => {
  const api = fakeApi((url, res, req) => {
    if (url.pathname === "/api/site/timeline" || url.pathname === "/api/site/en/timeline") {
      return { cards: [], nextCursor: null, dayCounts: {}, hot: [], filters: { category: null, channel: null, tag: null } };
    }
    if (url.pathname === "/api/admin/me") {
      if (!req.headers.cookie?.includes("aihot_admin=1")) {
        res.statusCode = 401;
        return { error: "unauthorized" };
      }
      return { name: "e2e-admin", csrf: "csrf-token", dev: false };
    }
    if (url.pathname === "/api/admin/nav-counts") {
      return {};
    }
    if (url.pathname === "/api/admin/sources") {
      return { rows: [], totals: { total: 0, enabled: 0, failing: 0, degraded: 0 }, page: 1, useLabels: {} };
    }
    if (url.pathname === "/api/admin/settings") {
      return { contact: { wechatQr: null, feishuQr: null }, targets: [], budgets: [] };
    }
  });
  web = await startWebServer(api);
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

const LOCALES = ["en", "ru", "zh"] as const;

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
  await expect(page.getByRole("link", { name: /Powered by Artanovskaya/i }).first()).toBeVisible();
});

test("Russian UI locale applies uniformly to desktop categories, mobile FilterSheet, and admin", async ({ page }) => {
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

  // Authenticated admin routes (/admin/sources & /admin/settings) use the same Russian UI locale
  await page.context().addCookies([{ name: "aihot_admin", value: "1", url: web.origin }]);
  await page.goto(`${web.origin}/admin/sources`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Источники" })).toBeVisible();
  await page.goto(`${web.origin}/admin/settings`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
});
