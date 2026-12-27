import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CATEGORY_KEYS } from "@aihot/contracts/taxonomy";

const ROOT = process.cwd();
const VALID_CATEGORIES = new Set<string>(CATEGORY_KEYS);

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "build", ".react-router", "dist"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) out.push(full);
  }
  return out;
}

test("audit: all ?category= links across web and modules use valid CATEGORY_KEYS", () => {
  const files = [
    ...walkSourceFiles(path.join(ROOT, "apps/web/app")),
    ...walkSourceFiles(path.join(ROOT, "modules")),
  ];
  const bad: string[] = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, idx) => {
      for (const match of line.matchAll(/category=([a-zA-Z0-9_-]+)/g)) {
        const key = match[1]!;
        if (!VALID_CATEGORIES.has(key)) {
          bad.push(`${path.relative(ROOT, file)}:${idx + 1} -> category=${key}`);
        }
      }
    });
  }
  assert.deepEqual(bad, [], `Invalid category query params found:\n${bad.join("\n")}`);
});

test("audit: runtime web/module code has no undefined SITE.url or hardcoded LAN hosts", () => {
  const files = [
    ...walkSourceFiles(path.join(ROOT, "apps/web/app")),
    ...walkSourceFiles(path.join(ROOT, "modules")),
  ];
  const bad: string[] = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, idx) => {
      if (/\bSITE\.url\b/.test(line)) {
        bad.push(`${path.relative(ROOT, file)}:${idx + 1} -> undefined SITE.url`);
      }
      if (/192\.168\.|localhost:3080/.test(line)) {
        bad.push(`${path.relative(ROOT, file)}:${idx + 1} -> hardcoded LAN/localhost URL`);
      }
    });
  }
  assert.deepEqual(bad, [], `Unsafe runtime references found:\n${bad.join("\n")}`);
});

test("audit: loadHotStrip does not hide 1-2 valid trending stories", () => {
  const src = fs.readFileSync(path.join(ROOT, "packages/backend/src/publication/hot.ts"), "utf8");
  assert.doesNotMatch(src, /ranking\.entries\.length\s*<\s*3/, "loadHotStrip must not discard 1-2 valid entries");
  assert.match(src, /ranking\.entries\.length\s*===\s*0/, "loadHotStrip should only return null when empty");
});

test("audit: hot lead card expands full width when no runners exist and cloud has spacing", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/app/routes/hot.tsx"), "utf8");
  assert.match(src, /runners\.length\s*>\s*0\s*\?\s*"[^"]*"\s*:\s*"lg:col-span-12"/, "Solo Lead card must span lg:col-span-12");
  assert.match(src, /<WorkforceTrendCloud\s+className="mt-6 mb-6"\s*\/>/, "WorkforceTrendCloud must have mt-6 spacing");
});

test("audit: sidebar promo card supports up to 5 rotating slots, readable 200px+ height, 10s interval, and omits 'Ad' label", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/app/components/shell/SidebarPromoSlots.tsx"), "utf8");
  assert.doesNotMatch(src, />\s*Ad\s*</, "SidebarPromoSlots must not show an 'Ad' label");
  assert.doesNotMatch(src, /text-ui-micro-/, "SidebarPromoSlots must not use tiny micro fonts (<11px)");
  assert.match(src, /min-h-\[200px\]/, "SidebarPromoSlots must maintain prominent 200px+ height");
  assert.match(src, /ROTATE_INTERVAL_MS\s*=\s*10_000/, "SidebarPromoSlots must rotate every 10 seconds");
  assert.match(src, /slice\(0,\s*5\)/, "SidebarPromoSlots must allow up to 5 slots");
});

test("audit: Dockerfile and update-check default branch matches lavatti/LabourLens main", () => {
  const dockerfile = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
  const updateCheck = fs.readFileSync(path.join(ROOT, "apps/web/app/lib/update-check.server.ts"), "utf8");
  assert.match(dockerfile, /ARG AIHOT_UPDATE_REPO=lavatti\/LabourLens/, "Dockerfile repo default must match lavatti/LabourLens");
  assert.match(dockerfile, /ARG AIHOT_UPDATE_BRANCH=main/, "Dockerfile branch default must match main");
  assert.match(updateCheck, /AIHOT_UPDATE_BRANCH\?\.trim\(\)\s*\|\|\s*"main"/, "update-check default branch must match main");
});
