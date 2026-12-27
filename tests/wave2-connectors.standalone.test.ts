import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import test from "node:test";
import { extractCsvText, extractPdfText } from "../packages/backend/src/content/documents.ts";
import { unsupportedConfig } from "../packages/backend/src/sources/config-keys.ts";
import { resolveJsonHeaders } from "../packages/backend/src/sources/json-list.ts";

test("json-list: resolveJsonHeaders allows SOURCE_HEADER_* only and blocks arbitrary env exfiltration", () => {
  const envKey = "SOURCE_HEADER_LABOURLENS_TEST_TOKEN";
  process.env[envKey] = "tok_test_value_123";
  process.env.SECRET_SHOULD_NEVER_LEAK = "super_secret_value";
  try {
    const headers = resolveJsonHeaders({
      Authorization: `env:${envKey}`,
      "X-Custom": "plain-value",
    });
    assert.equal(headers.Authorization, "tok_test_value_123");
    assert.equal(headers["X-Custom"], "plain-value");

    // Arbitrary process.env exfiltration MUST be rejected.
    assert.throws(
      () => resolveJsonHeaders({ "X-Dump": "env:SECRET_SHOULD_NEVER_LEAK" }),
      /SOURCE_HEADER_/,
    );
    assert.throws(
      () => resolveJsonHeaders({ "X-Dump": "env:DATABASE_URL" }),
      /SOURCE_HEADER_/,
    );
  } finally {
    delete process.env[envKey];
    delete process.env.SECRET_SHOULD_NEVER_LEAK;
  }

  // Missing SOURCE_HEADER_* returns generic error without leaking env name.
  assert.throws(
    () => resolveJsonHeaders({ Authorization: "env:SOURCE_HEADER_MISSING_999" }),
    (err: unknown) => err instanceof Error && /unavailable/.test(err.message) && !/MISSING_999/.test(err.message),
  );

  // Forbidden hop-by-hop/host headers and CRLF injection MUST be rejected.
  assert.throws(() => resolveJsonHeaders({ Host: "evil.example" }), /disallowed header/);
  assert.throws(() => resolveJsonHeaders({ "X-Bad": "ok\r\nInjected: yes" }), /invalid header value/);
});

test("config-keys: validates sitemap, ATS board coupling, pagination values, and headers", () => {
  assert.deepEqual(
    unsupportedConfig("web_list", { url: "https://example.com/sitemap.xml", parseMode: "sitemap" }),
    [],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", { mode: "greenhouse", board: "acme" }),
    [],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", { mode: "greenhouse" }),
    ["board"],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", { mode: "greenhouse", board: "../evil" }),
    ["board"],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", { url: "https://example.com/a.json", board: "acme" }),
    ["board"],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", {
      url: "https://example.com/api/items",
      headers: { "X-Leak": "env:DATABASE_URL" },
    }),
    ["headers.X-Leak"],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", {
      url: "https://example.com/api/items",
      pagination: { mode: "cursor", param: "after", nextPath: "meta.next", maxPages: 3 },
    }),
    [],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", {
      url: "https://example.com/api/items",
      pagination: { mode: "offset", maxPages: 99, unknownKey: 1 },
    }),
    ["pagination.unknownKey", "pagination.mode", "pagination.maxPages"],
  );
  assert.deepEqual(
    unsupportedConfig("json_list", {
      url: "https://example.com/api/items",
      pagination: { mode: "cursor" },
    }),
    ["pagination.nextPath"],
  );
});

test("documents: extractCsvText handles BOM, quoted fields, semicolon/TSV, and truncation", () => {
  const csv = '\uFEFFcompany;role;note\n"Acme, Inc.";Staff Engineer;"Remote ""EMEA"""\nGlobex;HRBP;Berlin\n';
  const doc = extractCsvText(csv, { maxRows: 2 });
  assert.ok(doc);
  assert.equal(doc.method, "csv");
  assert.equal(doc.rows, 2);
  assert.equal(doc.truncated, true);
  assert.match(doc.text, /Acme, Inc\. \| Staff Engineer \| Remote "EMEA"/);
  assert.match(doc.text, /truncated/);

  assert.throws(() => extractCsvText("a,b,c\n1,2,3\n", { maxBytes: 4 }));
});

test("documents: extractPdfText handles uncompressed/FlateDecode streams and enforces stream caps", () => {
  const uncompressedStream = "BT /F1 12 Tf (Labour market openings rose sharply in Q4 2026) Tj ET";
  const plainPdf = Buffer.from(
    `%PDF-1.4\n1 0 obj << /Length ${uncompressedStream.length} >>\nstream\n${uncompressedStream}\nendstream\nendobj\n%%EOF`,
    "latin1",
  );
  const plain = extractPdfText(plainPdf);
  assert.ok(plain);
  assert.equal(plain.method, "pdf-lite");
  assert.match(plain.text, /Labour market openings rose sharply in Q4 2026/);

  const flatePayload = deflateSync(
    Buffer.from("BT [(Eurostat) -120 (vacancy rate increased to 2.9 percent)] TJ ET", "latin1"),
  );
  const flatePdf = Buffer.concat([
    Buffer.from(`%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length ${flatePayload.length} >>\nstream\n`, "latin1"),
    flatePayload,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);
  const flate = extractPdfText(flatePdf);
  assert.ok(flate);
  assert.match(flate.text, /Eurostat vacancy rate increased to 2\.9 percent/);

  // Stream count cap sets truncated=true without hanging.
  const manyStreams = "%PDF-1.4\n" + Array.from({ length: 5 }, (_, i) => {
    const s = `BT (Line number ${i} with enough text) Tj ET`;
    return `${i + 1} 0 obj << /Length ${s.length} >>\nstream\n${s}\nendstream\nendobj\n`;
  }).join("") + "%%EOF";
  const capped = extractPdfText(Buffer.from(manyStreams, "latin1"), { maxStreams: 2 });
  assert.ok(capped);
  assert.equal(capped.truncated, true);

  // Unclosed parenthesis inside BT...ET terminates linearly without hanging.
  const unclosed = `BT (unclosed ${"(".repeat(2000)} text ET`;
  const unclosedPdf = Buffer.from(
    `%PDF-1.4\n1 0 obj << /Length ${unclosed.length} >>\nstream\n${unclosed}\nendstream\nendobj\n%%EOF`,
    "latin1",
  );
  assert.equal(extractPdfText(unclosedPdf), null);

  assert.equal(extractPdfText(Buffer.from("not a pdf file")), null);
  assert.equal(extractPdfText(Buffer.from("%PDF-1.4\n%%EOF")), null);
  assert.throws(() => extractPdfText(plainPdf, { maxBytes: 10 }));
});
