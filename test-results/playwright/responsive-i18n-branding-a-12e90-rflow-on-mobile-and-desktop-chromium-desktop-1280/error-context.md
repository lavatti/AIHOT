# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive-i18n-branding.spec.ts >> admin login page renders without horizontal overflow on mobile and desktop
- Location: apps/web/tests/e2e/responsive-i18n-branding.spec.ts:50:1

# Error details

```
Error: browserType.launch: Executable doesn't exist at /home/openclaw/.cache/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell
╔════════════════════════════════════════════════════════════╗
║ Looks like Playwright was just installed or updated.       ║
║ Please run the following command to download new browsers: ║
║                                                            ║
║     npx playwright install                                 ║
║                                                            ║
║ <3 Playwright Team                                         ║
╚════════════════════════════════════════════════════════════╝
```

```
TypeError: _web.close is not a function
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | import { fakeApi, startWebServer, type WebServer } from "../web-server.ts";
  3  | 
  4  | let web: WebServer;
  5  | 
  6  | test.beforeAll(async () => {
  7  |   const api = fakeApi();
  8  |   web = await startWebServer(api);
  9  | });
  10 | 
  11 | test.afterAll(async () => {
> 12 |   await web?.close();
     |              ^ TypeError: _web.close is not a function
  13 | });
  14 | 
  15 | const VIEWPORTS = [
  16 |   { name: "mobile-375", width: 375, height: 812 },
  17 |   { name: "mobile-390", width: 390, height: 844 },
  18 |   { name: "tablet-768", width: 768, height: 1024 },
  19 |   { name: "desktop-1280", width: 1280, height: 800 },
  20 |   { name: "desktop-1440", width: 1440, height: 900 },
  21 | ] as const;
  22 | 
  23 | const LOCALES = ["en", "ru", "zh"] as const;
  24 | 
  25 | test("public UI has no horizontal overflow and persists UI locale across reload", async ({ page }) => {
  26 |   for (const vp of VIEWPORTS) {
  27 |     await page.setViewportSize({ width: vp.width, height: vp.height });
  28 |     await page.goto(web.baseUrl, { waitUntil: "networkidle" });
  29 | 
  30 |     const overflow = await page.evaluate(() => {
  31 |       return document.documentElement.scrollWidth > window.innerWidth;
  32 |     });
  33 |     expect(overflow, `Horizontal overflow at ${vp.name} (${vp.width}px)`).toBe(false);
  34 |   }
  35 | 
  36 |   // Verify UI locale persistence without triggering extra API/LLM calls
  37 |   await page.setViewportSize({ width: 1280, height: 800 });
  38 |   await page.goto(web.url, { waitUntil: "networkidle" });
  39 | 
  40 |   for (const locale of LOCALES) {
  41 |     await page.evaluate((loc) => {
  42 |       localStorage.setItem("aihot-ui-locale", loc);
  43 |     }, locale);
  44 |     await page.reload({ waitUntil: "networkidle" });
  45 |     const stored = await page.evaluate(() => localStorage.getItem("aihot-ui-locale"));
  46 |     expect(stored).toBe(locale);
  47 |   }
  48 | });
  49 | 
  50 | test("admin login page renders without horizontal overflow on mobile and desktop", async ({ page }) => {
  51 |   for (const vp of [VIEWPORTS[0], VIEWPORTS[3]]) {
  52 |     await page.setViewportSize({ width: vp.width, height: vp.height });
  53 |     await page.goto(`${web.baseUrl}/admin/login`, { waitUntil: "networkidle" });
  54 |     const overflow = await page.evaluate(() => {
  55 |       return document.documentElement.scrollWidth > window.innerWidth;
  56 |     });
  57 |     expect(overflow, `Admin login overflow at ${vp.name}`).toBe(false);
  58 |     await expect(page.locator("form")).toBeVisible();
  59 |   }
  60 | });
  61 | 
```