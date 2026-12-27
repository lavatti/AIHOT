import assert from "node:assert/strict";
import test from "node:test";
import { detectCountriesFromText } from "../backend/countries.ts";

test("country-intelligence: detects US, GB, EU, MENA (EG, AE, SA), and falls back to GLOBAL", () => {
  assert.ok(detectCountriesFromText("BLS reports US payrolls rise").some((m) => m.code === "US"));
  assert.ok(detectCountriesFromText("UK ONS wage growth accelerates in London").some((m) => m.code === "GB"));
  assert.ok(detectCountriesFromText("Eurostat publishes EU employment directive").some((m) => m.code === "EU"));
  assert.ok(detectCountriesFromText("Cairo tech hiring accelerates in Egypt according to CAPMAS").some((m) => m.code === "EG"));
  assert.ok(detectCountriesFromText("Dubai expands talent visas across the UAE").some((m) => m.code === "AE"));
  assert.ok(detectCountriesFromText("Riyadh launches new workforce initiative in Saudi Arabia").some((m) => m.code === "SA"));
  const fallback = detectCountriesFromText("Remote work trends in modern software teams");
  assert.deepEqual(fallback.map((m) => m.code), ["GLOBAL"]);
  const fromSource = detectCountriesFromText("Quarterly hiring outlook accelerates", "", [], ["country:SG", "industry:finance"]);
  assert.deepEqual(fromSource.map((m) => m.code), ["SG"]);
});
