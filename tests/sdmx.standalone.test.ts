import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseSdmxJson, SdmxParseError } from "../packages/backend/src/sources/sdmx.ts";

const FIXTURES = path.join(process.cwd(), "tests/fixtures");
const META = {
  provider: "eurostat",
  datasetId: "jvs_q_nace2",
  sourceUrl: "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/jvs_q_nace2",
  licenseId: "CC-BY-4.0",
  fetchedAt: "2026-12-28T00:00:00.000Z",
};

test("sdmx: parses SDMX-JSON 1.0 series-grouped Eurostat fixture with provenance and skips null", () => {
  const raw = fs.readFileSync(path.join(FIXTURES, "sdmx-eurostat-sample.json"), "utf8");
  const res = parseSdmxJson(raw, META);

  assert.equal(res.version, "1.0");
  assert.equal(res.observations.length, 3);
  assert.equal(res.skippedMissing, 1);
  assert.equal(res.truncated, false);
  assert.equal(res.seriesCount, 2);
  assert.equal(res.provenance.provider, "eurostat");
  assert.equal(res.provenance.licenseId, "CC-BY-4.0");
  assert.match(res.provenance.contentSha256, /^[0-9a-f]{64}$/);

  const euQ3 = res.observations.find((o) => o.dimensions.GEO === "EU27_2020" && o.period === "2026-Q3");
  assert.ok(euQ3);
  assert.equal(euQ3.value, 2.5);
  assert.equal(euQ3.dimensionLabels.GEO, "European Union 27");
});

test("sdmx: sorts dimensions by keyPosition, merges dataSet constants, and rejects invalid keys/indices", () => {
  const payload = {
    data: {
      structures: [
        {
          dimensions: {
            dataSet: [
              { id: "FREQ", name: "Frequency", keyPosition: 0, values: [{ id: "M", name: "Monthly" }] },
            ],
            observation: [
              // Intentionally out of order vs keyPosition!
              { id: "TIME_PERIOD", name: "Period", keyPosition: 1, values: [{ id: "2026-10", name: "Oct 2026" }] },
              { id: "REF_AREA", name: "Country", keyPosition: 0, values: [{ id: "US", name: "United States" }] },
            ],
          },
        },
      ],
      dataSets: [
        {
          observations: {
            "0:0": [4.1],
            "0abc:0": [9.9], // trailing garbage rejected
            "0:9": [8.8], // out-of-bounds index rejected
            "0": [7.7], // wrong tuple length rejected
            "0:0 ": [Number.NaN], // NaN rejected
          },
        },
      ],
    },
  };

  const res = parseSdmxJson(payload, { ...META, provider: "oecd", datasetId: "LFS_UNEMP" });
  assert.equal(res.observations.length, 1);
  assert.equal(res.skippedMissing, 4);
  assert.equal(res.observations[0]!.dimensions.FREQ, "M");
  assert.equal(res.observations[0]!.dimensions.REF_AREA, "US");
  assert.equal(res.observations[0]!.period, "2026-10");
  assert.equal(res.observations[0]!.value, 4.1);
});

test("sdmx: rejects malformed JSON, empty structure, missing provenance, and oversized payload", () => {
  assert.throws(() => parseSdmxJson("{not-json", META), SdmxParseError);
  assert.throws(() => parseSdmxJson("{}", META), SdmxParseError);
  assert.throws(() => parseSdmxJson({ structure: {}, dataSets: [{}] }, META), SdmxParseError);
  assert.throws(() => parseSdmxJson("{}", { ...META, provider: "" }), SdmxParseError);
  assert.throws(() => parseSdmxJson("{\"a\":1}", { ...META, maxBytes: 4 }), SdmxParseError);
});
