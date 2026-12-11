// The reader's interface language (UI Locale): English by default, Russian, and the existing Chinese. Changing it
// changes the words and the interface typography only. It never changes the address, the article text, the content
// language or any request to the server. Server HTML is always English, so hydration must match.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { fakeApi, itemDetail, settle, startWebServer, visit, type WebServer } from "./web-server.ts";

const item = itemDetail({ id: "ui-locale-article", title: "界面语言固定文章", outline: [] });
const api = fakeApi((url) => (url.pathname === "/api/site/items/ui-locale-article" ? item : undefined));
let web: WebServer;
let browser: Browser;
before(async () => {
  web = await startWebServer(api);
  browser = await chromium.launch({ channel: "chromium" });
});
after(async () => { await browser?.close(); await web?.stop(); });

const desktop = { width: 1280, height: 800 };

/** A fresh browser context with the given interface language saved (or nothing saved when undefined). */
async function freshContext(uiLocale: string | undefined, font?: string): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: desktop, locale: "en-US" });
  await context.addInitScript(({ uiLocale, font }) => {
    try {
      if (uiLocale !== undefined) localStorage.setItem("aihot-ui-locale", uiLocale);
      if (font !== undefined) localStorage.setItem("aihot-font", font);
    } catch { /* storage refused: the default applies */ }
  }, { uiLocale, font });
  return context;
}

/** The menu button (更多 / More / Ещё) on the desktop shell. */
const moreButton = (page: Page) => page.getByRole("button", { name: /^(更多|More|Ещё)$/ }).first();

/** Chooses an interface language in 更多 (the segmented control named in itself). */
async function chooseUiLocale(page: Page, label: "English" | "Русский" | "中文") {
  await moreButton(page).click();
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.keyboard.press("Escape");
}

const htmlLang = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("lang"));
const uiAttr = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-ui-locale"));
const shellLang = (page: Page) => page.evaluate(() => document.querySelector("body > div")?.getAttribute("lang") ?? null);
const bodyFont = (page: Page) => page.evaluate(() => getComputedStyle(document.body).fontFamily);

test("English is the default interface and the server HTML is English", async () => {
  const context = await freshContext(undefined);
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    assert.equal(await uiAttr(page), "en");
    assert.equal(await htmlLang(page), "zh-CN", "<html lang> keeps the content's language");
    assert.equal(await shellLang(page), "en", "the interface container declares its own language");
    await moreButton(page).waitFor();
    assert.ok(await moreButton(page).isVisible());
  } finally {
    await context.close();
  }
});

test("the server HTML renders English interface text with no saved choice", async () => {
  const html = await (await fetch(web.origin + "/about")).text();
  assert.match(html, /<html lang="zh-CN"/, "html lang is content-based");
  assert.match(html, /<div lang="en" class="flex min-h-dvh/, "the shell's language is the English default");
});

test("choosing Русский changes the interface words, and the choice survives a reload", async () => {
  const context = await freshContext(undefined);
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    await chooseUiLocale(page, "Русский");
    assert.equal(await uiAttr(page), "ru");
    await moreButton(page).waitFor();
    assert.equal(await moreButton(page).textContent(), "Ещё");
    assert.equal(await page.evaluate(() => localStorage.getItem("aihot-ui-locale")), "ru");
    await page.reload();
    await visit(page, web.origin + "/about");
    assert.equal(await uiAttr(page), "ru");
    assert.equal(await moreButton(page).textContent(), "Ещё");
  } finally {
    await context.close();
  }
});

test("choosing English again restores the English words", async () => {
  const context = await freshContext("ru");
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    await chooseUiLocale(page, "English");
    assert.equal(await uiAttr(page), "en");
    assert.equal(await moreButton(page).textContent(), "More");
  } finally {
    await context.close();
  }
});

test("Chinese stays available and shows the existing Chinese interface", async () => {
  const context = await freshContext(undefined);
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    await chooseUiLocale(page, "中文");
    assert.equal(await uiAttr(page), "zh");
    assert.equal(await moreButton(page).textContent(), "更多");
  } finally {
    await context.close();
  }
});

test("changing the interface language never changes the address or the content language", async () => {
  const context = await freshContext(undefined);
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/items/ui-locale-article?from=test#body");
    const before = page.url();
    const htmlBefore = await htmlLang(page);
    await chooseUiLocale(page, "Русский");
    await moreButton(page).waitFor();
    assert.equal(page.url(), before, "the URL, query and hash are unchanged");
    assert.equal(await htmlLang(page), htmlBefore, "<html lang> is unchanged");
  } finally {
    await context.close();
  }
});

test("switching the interface language sends no request to the server", async () => {
  const context = await freshContext(undefined);
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/items/ui-locale-article");
    await settle(page);
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.method() + " " + new URL(request.url()).pathname));
    await chooseUiLocale(page, "Русский");
    await chooseUiLocale(page, "中文");
    await chooseUiLocale(page, "English");
    // Wait for the observable end state (the language attribute), not for a fixed delay.
    await expect(page.locator("html")).toHaveAttribute("data-ui-locale", "en");
    assert.deepEqual(requests, [], "no document, API or content request is caused by the interface language");
  } finally {
    await context.close();
  }
});

for (const uiLocale of ["en", "ru", "zh"] as const) {
  test(`no hydration error with the saved interface language ${uiLocale}`, async () => {
    const context = await freshContext(uiLocale);
    const page = await context.newPage();
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat|did not match|Minified React error #418|#423|#425/i.test(message.text())) problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    try {
      await visit(page, web.origin + "/about");
      await settle(page);
      assert.deepEqual(problems, []);
    } finally {
      await context.close();
    }
  });
}

test("the article keeps its own language and typography whatever the interface language", async () => {
  const context = await freshContext("ru");
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/items/ui-locale-article");
    await settle(page);
    const article = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".prose");
      return el ? { lang: el.getAttribute("lang"), font: getComputedStyle(el).fontFamily } : null;
    });
    assert.ok(article, "article body rendered");
    assert.equal(article.lang, "zh-CN", "the body declares the Chinese content language");
    const systemStack = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.fontFamily = "var(--font-sans)";
      document.body.appendChild(probe);
      const font = getComputedStyle(probe).fontFamily;
      probe.remove();
      return font;
    });
    assert.equal(article.font, systemStack, "article text keeps the content stack under the Russian interface");
    assert.notEqual(await bodyFont(page), systemStack, "the interface itself uses the Russian stack");
  } finally {
    await context.close();
  }
});

test("Russian interface typography is the Cyrillic-first stack, and English keeps the system stack", async () => {
  const english = await freshContext(undefined);
  const enPage = await english.newPage();
  let enFont: string;
  try {
    await visit(enPage, web.origin + "/about");
    enFont = await bodyFont(enPage);
  } finally {
    await english.close();
  }
  const russian = await freshContext("ru");
  const ruPage = await russian.newPage();
  try {
    await visit(ruPage, web.origin + "/about");
    const ruFont = await bodyFont(ruPage);
    assert.match(ruFont, /Roboto/, "the Russian stack lists a Cyrillic-capable family");
    assert.notEqual(ruFont, enFont, "the Russian stack is not the English stack");
    assert.match(ruFont, /PingFang SC|Noto Sans CJK SC|Microsoft YaHei/, "CJK fallbacks are kept for Chinese titles in the interface");
  } finally {
    await russian.close();
  }
});

test("changing the interface language keeps the chosen font size", async () => {
  const context = await freshContext(undefined);
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    const size = () => page.evaluate(() => getComputedStyle(document.body).fontSize);
    const before = await size();
    await chooseUiLocale(page, "Русский");
    assert.equal(await size(), before);
  } finally {
    await context.close();
  }
});

test("browser font mode stays the browser's, whatever the interface language", async () => {
  const context = await freshContext(undefined, "browser");
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-font")), "browser");
    await chooseUiLocale(page, "Русский");
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-font")), "browser");
    assert.equal(await page.evaluate(() => localStorage.getItem("aihot-font")), "browser", "the font choice is untouched");
    const inherited = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    assert.ok(!/Roboto/.test(inherited), "the Russian system stack is not forced in browser font mode");
  } finally {
    await context.close();
  }
});

test("the back office keeps its own language and typography whatever the interface language", async () => {
  // The sign-in page is the back office's real route (routes.ts: admin/login); its own area carries its typography.
  const areaFont = async (uiLocale: string | undefined) => {
    const context = await freshContext(uiLocale);
    const page = await context.newPage();
    try {
      await visit(page, web.origin + "/admin/login");
      await page.waitForSelector(".admin-area");
      return {
        font: await page.evaluate(() => getComputedStyle(document.querySelector(".admin-area")!).fontFamily),
        title: await page.title(),
        text: await page.evaluate(() => document.querySelector(".admin-area")!.textContent ?? ""),
      };
    } finally {
      await context.close();
    }
  };
  const english = await areaFont(undefined);
  const russian = await areaFont("ru");
  assert.equal(russian.font, english.font, "the back office keeps its own font under a Russian interface");
  assert.match(russian.title, /登录/, "the back office stays Chinese");
  assert.equal(russian.text, english.text, "public interface words do not reach the back office");
  assert.ok(!russian.text.includes("Ещё") && !russian.text.includes("Русский"), "no Russian public words in the back office");
});

// Three layers of typography verification, kept separate (see _bmad-output/ui-locale-architecture.md, section "Typography verification").
// A: the CSS font stacks the browser computes. B: the installed fonts and their character coverage, read from the font
// files with fontconfig. C: screenshots of representative samples for visual review. None of them alone proves that a
// given glyph was drawn from a given font.

const SAMPLES = {
  en: "Hello, World 0123 — The quick brown fox",
  ru: "Привет, мир! Ёж — съешь ещё этих мягких французских булок. ЁЖИК ёж",
  zh: "中文资讯动态精选：今日热点，一目了然",
  mixedLatinCyrillic: "AIHOT · Привет, Ёё · Latin and Кириллица",
  mixedLatinChinese: "AIHOT 中文资讯 · Latin and 中文",
};

/** fontconfig's answer for one family: the file it resolves to and whether the family name matches the request. */
function fcFamily(family: string): { file: string; family: string } {
  const out = execFileSync("fc-match", ["-f", "%{file}\t%{family}", family], { encoding: "utf8" });
  const [file, matched] = out.split("\t");
  return { file: file!, family: matched! };
}

/** The character ranges a font file covers, read from its own data (fc-query reports the font's charset). */
function coverage(file: string): Array<[number, number]> {
  const charset = execFileSync("fc-query", ["-f", "%{charset}", file], { encoding: "utf8" });
  return charset.trim().split(/\s+/).filter(Boolean).map((range) => {
    const [a, b] = range.split("-").map((hex) => parseInt(hex, 16));
    return [a!, b ?? a!] as [number, number];
  });
}

const covers = (ranges: Array<[number, number]>, code: number) => ranges.some(([a, b]) => code >= a && code <= b);

test("A (CSS): English, Russian and Chinese interfaces compute the expected font stacks", async () => {
  const stackOf = async (uiLocale: string | undefined) => {
    const context = await freshContext(uiLocale);
    const page = await context.newPage();
    try {
      await visit(page, web.origin + "/about");
      return await bodyFont(page);
    } finally {
      await context.close();
    }
  };
  const en = await stackOf(undefined);
  const ru = await stackOf("ru");
  const zh = await stackOf("zh");
  assert.match(en, /system-ui/, "English keeps the existing system stack");
  assert.match(ru, /Roboto/, "Russian lists a Cyrillic-capable family first");
  assert.match(zh, /PingFang SC/, "Chinese keeps the CJK fallbacks");
  assert.notEqual(ru, en);
  assert.equal(zh, en, "Chinese uses the unchanged site stack");
});

test("B (installed fonts): every sample character is covered by the font file fontconfig selects for it", () => {
  const fallback = fcFamily("sans-serif:charset=0");
  assert.ok(fallback.file, "fontconfig resolves a sans-serif font on this machine");
  for (const [name, text] of Object.entries(SAMPLES)) {
    for (const char of new Set([...text].filter((c) => c.trim()))) {
      const code = char.codePointAt(0)!;
      const selected = fcFamily(`sans-serif:charset=${code.toString(16)}`);
      assert.ok(covers(coverage(selected.file), code), `${name}: "${char}" (U+${code.toString(16).toUpperCase()}) is not covered by ${selected.file}`);
    }
  }
});

test("B (installed fonts): the stack families the Russian interface requests are installed or reported as substitutions", () => {
  // fc-match reports what it resolves each family to; a substitution is recorded, not hidden.
  const requested = ["Roboto", "Noto Sans", "Arial", "Noto Sans CJK SC"];
  const resolved = requested.map((family) => ({ requested: family, ...fcFamily(family) }));
  for (const r of resolved) console.log(`fontconfig: ${r.requested} -> ${r.family} (${r.file})`);
  assert.ok(resolved.every((r) => r.file), "every requested family resolves to a file");
});

test("C (visual): representative English, Russian, Chinese and mixed samples are captured for review", async () => {
  const context = await freshContext("ru");
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    await page.evaluate((samples) => {
      const box = document.createElement("div");
      box.id = "ui-font-samples";
      box.style.cssText = "position:fixed;left:0;top:0;z-index:99999;background:#fff;color:#111;padding:16px;width:640px;font-size:20px;line-height:1.8";
      for (const text of Object.values(samples)) {
        const p = document.createElement("p");
        p.textContent = text;
        box.appendChild(p);
      }
      document.body.appendChild(box);
    }, SAMPLES);
    // Written outside the repository: the samples are evidence for a reviewer, not a file to commit.
    const dir = join(tmpdir(), "aihot-ui-font-samples");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "ui-font-samples.png");
    await page.locator("#ui-font-samples").screenshot({ path: file });
    console.log(`font samples screenshot: ${file}`);
  } finally {
    await context.close();
  }
});

// Chromium's font report (CSS.getPlatformFontsForNode) returned an empty list for every sample in this environment.
// It is not a passing check and not a skip: it stays visible as a todo until the tool is shown to work here.
test("CDP platform-font report for each sample", {
  todo: "CSS.getPlatformFontsForNode returns an empty list for every sample in this environment (Chromium 149, Playwright 1.61.1); tracked in _bmad-output/ui-locale-architecture.md",
}, async () => {
  const context = await freshContext("ru");
  const page = await context.newPage();
  try {
    await visit(page, web.origin + "/about");
    const session = await context.newCDPSession(page);
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    await session.send("DOM.getDocument", { depth: 0 });
    const fonts = await page.evaluate((samples) => Object.entries(samples).map(([id, text]) => {
      const p = document.createElement("p");
      p.id = "cdp-" + id;
      p.textContent = text;
      document.body.appendChild(p);
      return p.id;
    }), SAMPLES);
    for (const id of fonts) {
      const { result } = await session.send("Runtime.evaluate", { expression: `document.getElementById(${JSON.stringify(id)})`, objectGroup: "fonts" });
      const { nodeId } = await session.send("DOM.requestNode", { objectId: result.objectId! });
      const report = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      assert.ok(report.fonts.length > 0, `no platform font reported for ${id}`);
    }
  } finally {
    await context.close();
  }
});
