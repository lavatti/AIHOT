import test from "node:test";
import assert from "node:assert/strict";
import { SITE } from "@aihot/site";

test("core site configuration exposes required branding and timezone fields", () => {
  assert.ok(SITE.name.length > 0);
  assert.ok(SITE.timezone.length > 0);
  assert.equal(typeof SITE.subtitle, "string");
});

test("a second independent project config can be defined without modifying Core", () => {
  const baseName = SITE.name;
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
  assert.equal(SITE.name, baseName);
});
