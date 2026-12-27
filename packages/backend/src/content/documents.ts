// Zero-dependency bounded text extractors for CSV/TSV and uncompressed/deflate PDF documents.
// Protects against oversized payloads, zip-bomb streams, and ReDoS; scanned/image PDFs return null honestly.
import { inflateSync } from "node:zlib";

export const DEFAULT_CSV_MAX_BYTES = 8 * 1024 * 1024; // 8 MiB
export const DEFAULT_CSV_MAX_ROWS = 500;
export const DEFAULT_PDF_MAX_BYTES = 16 * 1024 * 1024; // 16 MiB
export const DEFAULT_PDF_MAX_INFLATED_BYTES = 4 * 1024 * 1024; // 4 MiB per stream
export const DEFAULT_PDF_MAX_TOTAL_INFLATED_BYTES = 16 * 1024 * 1024; // 16 MiB cumulative
export const DEFAULT_PDF_MAX_STREAMS = 100;
export const DEFAULT_PDF_MAX_TEXT_CHARS = 120_000;

export interface ExtractedDocument {
  text: string;
  method: "csv" | "pdf-lite";
  rows?: number;
  truncated: boolean;
}

function detectDelimiter(headerLine: string): "," | ";" | "\t" {
  const counts = {
    "\t": (headerLine.match(/\t/g) ?? []).length,
    ";": (headerLine.match(/;/g) ?? []).length,
    ",": (headerLine.match(/,/g) ?? []).length,
  };
  if (counts["\t"] >= counts[";"] && counts["\t"] >= counts[","] && counts["\t"] > 0) return "\t";
  if (counts[";"] >= counts[","] && counts[";"] > 0) return ";";
  return ",";
}

/** RFC-4180 quote-aware CSV/TSV row parser. */
function parseCsvRows(input: string, delimiter: string, maxRows: number): { rows: string[][]; truncated: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let truncated = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    const next = input[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(field.trim());
      field = "";
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      if (rows.length >= maxRows) {
        truncated = i < input.length - 1;
        break;
      }
    } else {
      field += ch;
    }
  }
  if (!truncated && (field.length > 0 || row.length > 0)) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return { rows, truncated };
}

export function extractCsvText(
  raw: string | Buffer,
  opts: { maxBytes?: number; maxRows?: number; delimiter?: "," | ";" | "\t" } = {},
): ExtractedDocument | null {
  const maxBytes = opts.maxBytes ?? DEFAULT_CSV_MAX_BYTES;
  const maxRows = opts.maxRows ?? DEFAULT_CSV_MAX_ROWS;
  const buf = typeof raw === "string" ? Buffer.from(raw, "utf8") : raw;
  if (buf.byteLength > maxBytes) {
    throw new Error(`CSV payload exceeds maxBytes (${maxBytes})`);
  }
  const text = buf.toString("utf8").replace(/^\uFEFF/, "").trim();
  if (!text) return null;
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = opts.delimiter ?? detectDelimiter(firstLine);
  const { rows, truncated } = parseCsvRows(text, delimiter, maxRows);
  if (rows.length === 0) return null;
  const lines = rows.map((cols) => cols.join(" | "));
  if (truncated) lines.push("... (truncated)");
  return {
    text: lines.join("\n"),
    method: "csv",
    rows: rows.length,
    truncated,
  };
}

/** Linear single-pass scanner for PDF literal strings inside BT...ET blocks (zero ReDoS). */
function readPdfLiteral(src: string, openIdx: number): { text: string; endIdx: number } {
  let out = "";
  let depth = 1;
  let i = openIdx + 1;
  while (i < src.length && depth > 0) {
    const ch = src[i]!;
    if (ch === "\\") {
      const next = src[i + 1];
      if (next === undefined) break;
      if (next === "n") out += "\n";
      else if (next === "r" || next === "t") out += " ";
      else if (next >= "0" && next <= "7") {
        let oct = next;
        if (src[i + 2] && src[i + 2]! >= "0" && src[i + 2]! <= "7") oct += src[i + 2];
        if (oct.length === 2 && src[i + 3] && src[i + 3]! >= "0" && src[i + 3]! <= "7") oct += src[i + 3];
        out += String.fromCharCode(parseInt(oct, 8));
        i += oct.length + 1;
        continue;
      } else {
        out += next;
      }
      i += 2;
      continue;
    }
    if (ch === "(") {
      depth += 1;
      out += ch;
    } else if (ch === ")") {
      depth -= 1;
      if (depth > 0) out += ch;
    } else {
      out += ch;
    }
    i += 1;
  }
  return { text: depth === 0 ? out : "", endIdx: i };
}

function extractTextFromPdfStream(streamText: string): string[] {
  const out: string[] = [];
  let pos = 0;
  while (pos < streamText.length) {
    const bt = streamText.indexOf("BT", pos);
    if (bt < 0) break;
    const et = streamText.indexOf("ET", bt + 2);
    if (et < 0) break;
    const block = streamText.slice(bt + 2, et);
    let i = 0;
    while (i < block.length) {
      const ch = block[i]!;
      if (ch === "(") {
        const lit = readPdfLiteral(block, i);
        const s = lit.text.trim();
        if (s) out.push(s);
        i = lit.endIdx;
        continue;
      }
      if (ch === "[") {
        const close = block.indexOf("]", i + 1);
        if (close > i) {
          const tail = block.slice(close + 1, close + 8).trimStart();
          if (tail.startsWith("TJ")) {
            const parts: string[] = [];
            let j = i + 1;
            while (j < close) {
              if (block[j] === "(") {
                const lit = readPdfLiteral(block, j);
                parts.push(lit.text);
                j = Math.max(j + 1, lit.endIdx);
              } else {
                j += 1;
              }
            }
            const joined = parts.join(" ").replace(/\s+/g, " ").trim();
            if (joined) out.push(joined);
            i = close + 1;
            continue;
          }
        }
      }
      i += 1;
    }
    pos = et + 2;
  }
  return out;
}

/**
 * Bounded, zero-dependency PDF text extractor (supports uncompressed and FlateDecode text streams).
 * Caps stream count and cumulative inflated bytes to protect the event loop from zip bombs.
 */
export function extractPdfText(
  buffer: Buffer,
  opts: {
    maxBytes?: number;
    maxInflatedBytes?: number;
    maxTotalInflatedBytes?: number;
    maxStreams?: number;
    maxTextChars?: number;
  } = {},
): ExtractedDocument | null {
  const maxBytes = opts.maxBytes ?? DEFAULT_PDF_MAX_BYTES;
  const maxInflated = opts.maxInflatedBytes ?? DEFAULT_PDF_MAX_INFLATED_BYTES;
  const maxTotalInflated = opts.maxTotalInflatedBytes ?? DEFAULT_PDF_MAX_TOTAL_INFLATED_BYTES;
  const maxStreams = opts.maxStreams ?? DEFAULT_PDF_MAX_STREAMS;
  const maxTextChars = opts.maxTextChars ?? DEFAULT_PDF_MAX_TEXT_CHARS;
  if (buffer.byteLength > maxBytes) {
    throw new Error(`PDF payload exceeds maxBytes (${maxBytes})`);
  }
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") return null;

  const raw = buffer.toString("latin1");
  const chunks: string[] = [];
  let totalChars = 0;
  let totalInflated = 0;
  let streamCount = 0;
  let truncated = false;
  let cursor = 0;

  while (cursor < raw.length && streamCount < maxStreams) {
    const streamKw = raw.indexOf("stream", cursor);
    if (streamKw < 0) break;
    const afterKw = streamKw + 6;
    let bodyStart = -1;
    if (raw[afterKw] === "\r" && raw[afterKw + 1] === "\n") bodyStart = afterKw + 2;
    else if (raw[afterKw] === "\n") bodyStart = afterKw + 1;
    if (bodyStart < 0) {
      cursor = afterKw;
      continue;
    }

    const dictStart = raw.lastIndexOf("<<", streamKw);
    const dictEnd = dictStart >= 0 ? raw.indexOf(">>", dictStart) : -1;
    const dict = dictStart >= 0 && dictEnd >= 0 && dictEnd < streamKw ? raw.slice(dictStart, dictEnd + 2) : "";
    const lengthMatch = /\/Length\s+(\d+)\b/.exec(dict);
    const declaredLen = lengthMatch ? Number(lengthMatch[1]) : -1;

    let bodyEnd = -1;
    if (declaredLen >= 0 && bodyStart + declaredLen <= raw.length) {
      const checkEnd = raw.indexOf("endstream", bodyStart + declaredLen);
      if (checkEnd >= bodyStart + declaredLen && checkEnd - (bodyStart + declaredLen) <= 4) {
        bodyEnd = bodyStart + declaredLen;
      }
    }
    if (bodyEnd < 0) {
      const endKw = raw.indexOf("endstream", bodyStart);
      if (endKw < 0) break;
      bodyEnd = endKw;
      if (bodyEnd > bodyStart && raw[bodyEnd - 1] === "\n") bodyEnd -= 1;
      if (bodyEnd > bodyStart && raw[bodyEnd - 1] === "\r") bodyEnd -= 1;
    }

    streamCount += 1;
    cursor = bodyEnd + 9;
    const bodyBuf = buffer.subarray(bodyStart, bodyEnd);

    let decoded: string;
    if (/\/FlateDecode\b/.test(dict)) {
      const remaining = maxTotalInflated - totalInflated;
      if (remaining <= 0) {
        truncated = true;
        break;
      }
      try {
        const inflated = inflateSync(bodyBuf, { maxOutputLength: Math.min(maxInflated, remaining) });
        totalInflated += inflated.byteLength;
        decoded = inflated.toString("latin1");
      } catch {
        continue;
      }
    } else {
      decoded = raw.slice(bodyStart, bodyEnd);
    }

    const lines = extractTextFromPdfStream(decoded);
    for (const line of lines) {
      if (totalChars + line.length + 1 > maxTextChars) {
        truncated = true;
        break;
      }
      chunks.push(line);
      totalChars += line.length + 1;
    }
    if (truncated) break;
  }

  if (streamCount >= maxStreams) truncated = true;
  const text = chunks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 20) return null;
  return { text, method: "pdf-lite", truncated };
}
