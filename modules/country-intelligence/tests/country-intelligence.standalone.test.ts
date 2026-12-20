import assert from "node:assert/strict";
import test from "node:test";
import { detectCountriesFromText } from "../backend/countries.ts";

test("country-intelligence: detects US, GB, EU, and falls back to GLOBAL", () => {
  assert.ok(detectCountriesFromText("BLS reports US payrolls rise").some((m) => m.code === "US"));
  assert.ok(detectCountriesFromText("UK ONS wage growth accelerates in London").some((m) => m.code === "GB"));
  assert.ok(detectCountriesFromText("Eurostat publishes EU employment directive").some((m) => m.code === "EU"));
  const fallback = detectCountriesFromText("Remote work trends in modern software teams");
  assert.deepEqual(fallback.map((m) => m.code), ["GLOBAL"]);
});
