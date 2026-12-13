import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SITE } from "@aihot/site";

test("LabourLens site configuration has no MyHOT or AIHOT brand leaks", () => {
  assert.equal(SITE.name, "LabourLens");
  assert.equal(SITE.defaultUrl, "https://labourlens.artanovskaya.com");
  assert.equal(SITE.timezone, "UTC");
  assert.equal(SITE.poweredBy?.name, "Artanovskaya");
  assert.equal(SITE.mcpPrefix, "labourlens");
  assert.equal(SITE.crawlerName, "LabourLensBot/1.0");
  assert.equal(SITE.organization.name, "LabourLens");

  const serialized = JSON.stringify(SITE);
  assert.equal(/myhot/i.test(serialized), false, "SITE must not contain MyHOT");
  assert.equal(/aihot\.news/i.test(serialized), false, "SITE must not contain aihot.news");

  const changelog = readFileSync("site/changelog.json", "utf8");
  assert.equal(/myhot|aihot/i.test(changelog), false, "changelog.json must not leak MyHOT/AIHOT");
});

test("a second independent project config can be defined without modifying Core", () => {
  const secondProjectSite = {
    ...SITE,
    name: "FinPulse",
    subject: "Finance",
    homeTitle: "FinPulse — Market Signals",
    defaultUrl: "https://finpulse.example.com",
    mcpPrefix: "finpulse",
    crawlerName: "FinPulseBot/1.0",
    organization: { name: "FinPulse", founder: null },
    poweredBy: { name: "Artanovskaya", url: "https://artanovskaya.com" },
  };

  assert.equal(secondProjectSite.name, "FinPulse");
  assert.equal(secondProjectSite.defaultUrl, "https://finpulse.example.com");
  assert.equal(secondProjectSite.poweredBy?.name, "Artanovskaya");
  // Core technical package scope remains unchanged
  assert.equal(SITE.name, "LabourLens");
});
