import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  parseBlsSeriesPayload,
  parseEurostatVacancyPayload,
} from "../modules/labor-indices/backend/macro-anchors.ts";

test("macro-anchors: parses Eurostat SDMX-JSON fixture via parseSdmxJson", () => {
  const sample = readFileSync(join(import.meta.dirname, "fixtures", "sdmx-eurostat-sample.json"), "utf8");
  const parsed = parseEurostatVacancyPayload(sample);
  assert.ok(parsed);
  assert.equal(typeof parsed.value, "number");
  assert.ok(Number.isFinite(parsed.value));
  assert.equal(parsed.parserVersion, "sdmx-json-v1");
  assert.match(parsed.license, /Eurostat/);
  assert.equal(parsed.rawHash.length, 64);
});

test("macro-anchors: parses BLS Public API v1 payload with provenance", () => {
  const payload = JSON.stringify({
    status: "REQUEST_SUCCEEDED",
    Results: {
      series: [
        {
          seriesID: "JTS000000000000000JOR",
          data: [{ year: "2026", period: "M10", periodName: "October", value: "4.6" }],
        },
      ],
    },
  });
  const parsed = parseBlsSeriesPayload(
    payload,
    "JTS000000000000000JOR",
    "https://api.bls.gov/publicAPI/v1/timeseries/data/JTS000000000000000JOR",
  );
  assert.ok(parsed);
  assert.equal(parsed.value, 4.6);
  assert.equal(parsed.formatted, "4.6");
  assert.equal(parsed.period, "2026-10");
  assert.equal(parsed.parserVersion, "bls-public-api-v1");
  assert.match(parsed.license, /BLS/);
  assert.equal(parsed.rawHash.length, 64);
});

test("macro-anchors: contains zero raw fetch() calls", () => {
  const src = readFileSync(
    join(import.meta.dirname, "..", "modules", "labor-indices", "backend", "macro-anchors.ts"),
    "utf8",
  );
  assert.doesNotMatch(src, /\bfetch\s*\(/);
  assert.match(src, /\bguardedFetch\s*\(/);
  assert.match(src, /\bparseSdmxJson\s*\(/);
});
