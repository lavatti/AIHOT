// Pure deterministic SDMX-JSON (1.0 & 2.0) parser for structured labour-market statistics.
// Keeps statistical observations strictly separated from news publication rows (Data Class 2).
import { createHash } from "node:crypto";

export const DEFAULT_SDMX_MAX_BYTES = 16 * 1024 * 1024; // 16 MiB
export const DEFAULT_SDMX_MAX_OBSERVATIONS = 5000;
export const SDMX_PARSER_VERSION = "sdmx-json-v1";

export class SdmxParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SdmxParseError";
  }
}

export interface SdmxDimensionValue {
  id: string;
  name: string;
}

export interface SdmxDimension {
  id: string;
  name: string;
  keyPosition: number;
  values: SdmxDimensionValue[];
}

export interface SdmxProvenance {
  provider: string;
  datasetId: string;
  sourceUrl: string;
  licenseId: string;
  fetchedAt: string;
  contentSha256: string;
  parserVersion: string;
}

export interface SdmxObservation {
  seriesKey: string;
  period: string;
  value: number;
  dimensions: Record<string, string>;
  dimensionLabels: Record<string, string>;
  provenance: SdmxProvenance;
}

export interface SdmxParseResult {
  version: "1.0" | "2.0";
  observations: SdmxObservation[];
  skippedMissing: number;
  truncated: boolean;
  seriesCount: number;
  provenance: SdmxProvenance;
}

export interface SdmxParseMeta {
  provider: string;
  datasetId: string;
  sourceUrl: string;
  licenseId: string;
  fetchedAt?: string;
  maxBytes?: number;
  maxObservations?: number;
}

const INDEX_RE = /^\d+$/;

function readDimensions(rawDims: unknown): SdmxDimension[] {
  if (!Array.isArray(rawDims)) return [];
  return rawDims
    .map((d: any, idx) => ({
      id: String(d?.id ?? `DIM_${idx}`),
      name: String(d?.name ?? d?.id ?? `DIM_${idx}`),
      keyPosition: typeof d?.keyPosition === "number" && Number.isInteger(d.keyPosition) ? d.keyPosition : idx,
      values: Array.isArray(d?.values)
        ? d.values.map((v: any, vi: number) => ({
            id: String(v?.id ?? v?.name ?? vi),
            name: String(v?.name ?? v?.id ?? vi),
          }))
        : [],
    }))
    .sort((a, b) => a.keyPosition - b.keyPosition);
}

function isTimeDimension(dim: SdmxDimension): boolean {
  const id = dim.id.toUpperCase();
  return id === "TIME_PERIOD" || id === "TIME" || id === "PERIOD";
}

function parseKeyIndices(key: string, expectedLen: number): number[] | null {
  const parts = key.split(":");
  if (parts.length !== expectedLen) return null;
  const indices: number[] = [];
  for (const part of parts) {
    if (!INDEX_RE.test(part)) return null;
    indices.push(Number(part));
  }
  return indices;
}

function extractValueAndDims(
  indices: readonly number[],
  dims: readonly SdmxDimension[],
): { dimensions: Record<string, string>; dimensionLabels: Record<string, string>; period: string; seriesParts: string[] } | null {
  const dimensions: Record<string, string> = {};
  const dimensionLabels: Record<string, string> = {};
  const seriesParts: string[] = [];
  let period = "";

  for (let i = 0; i < dims.length; i++) {
    const dim = dims[i]!;
    const idx = indices[i];
    if (idx === undefined || idx < 0 || idx >= dim.values.length) {
      return null;
    }
    const val = dim.values[idx]!;
    dimensions[dim.id] = val.id;
    dimensionLabels[dim.id] = val.name;
    if (isTimeDimension(dim)) {
      period = val.id;
    } else {
      seriesParts.push(`${dim.id}=${val.id}`);
    }
  }

  return { dimensions, dimensionLabels, period, seriesParts };
}

function extractConstantDatasetDims(
  dims: readonly SdmxDimension[],
): { dimensions: Record<string, string>; dimensionLabels: Record<string, string>; seriesParts: string[] } {
  const dimensions: Record<string, string> = {};
  const dimensionLabels: Record<string, string> = {};
  const seriesParts: string[] = [];
  for (const dim of dims) {
    if (dim.values.length !== 1) continue;
    const val = dim.values[0]!;
    dimensions[dim.id] = val.id;
    dimensionLabels[dim.id] = val.name;
    if (!isTimeDimension(dim)) {
      seriesParts.push(`${dim.id}=${val.id}`);
    }
  }
  return { dimensions, dimensionLabels, seriesParts };
}

/**
 * Pure, deterministic parser for SDMX-JSON 1.0 (Eurostat/OECD/ILO legacy) and 2.0 (Eurostat/ECB/SDMX v2).
 * Extracts numeric observations with full provenance and licensing metadata.
 */
export function parseSdmxJson(rawInput: string | Record<string, any>, meta: SdmxParseMeta): SdmxParseResult {
  if (!meta.provider?.trim() || !meta.datasetId?.trim() || !meta.sourceUrl?.trim() || !meta.licenseId?.trim()) {
    throw new SdmxParseError("Missing required provenance fields (provider, datasetId, sourceUrl, licenseId)");
  }

  const maxBytes = meta.maxBytes ?? DEFAULT_SDMX_MAX_BYTES;
  const maxObservations = meta.maxObservations ?? DEFAULT_SDMX_MAX_OBSERVATIONS;

  let doc: Record<string, any>;
  let serialized: string;
  if (typeof rawInput === "string") {
    const byteLength = Buffer.byteLength(rawInput, "utf8");
    if (byteLength > maxBytes) {
      throw new SdmxParseError(`SDMX-JSON exceeds max size (${byteLength} > ${maxBytes} bytes)`);
    }
    serialized = rawInput;
    try {
      doc = JSON.parse(rawInput);
    } catch (err) {
      throw new SdmxParseError(`Invalid SDMX-JSON payload: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    doc = rawInput;
    serialized = JSON.stringify(rawInput);
    const byteLength = Buffer.byteLength(serialized, "utf8");
    if (byteLength > maxBytes) {
      throw new SdmxParseError(`SDMX-JSON exceeds max size (${byteLength} > ${maxBytes} bytes)`);
    }
  }

  if (!doc || typeof doc !== "object") {
    throw new SdmxParseError("SDMX-JSON root must be an object");
  }

  // Detect SDMX-JSON 2.0 (`data.structures` + `data.dataSets`) vs 1.0 (`structure` + `dataSets`)
  const isV2 = Boolean(doc.data && Array.isArray(doc.data.dataSets) && Array.isArray(doc.data.structures));
  const version: "1.0" | "2.0" = isV2 ? "2.0" : "1.0";
  const structure = isV2 ? doc.data.structures[0] : doc.structure;
  const dataSets = isV2 ? doc.data.dataSets : doc.dataSets;

  if (!structure || !Array.isArray(dataSets) || dataSets.length === 0) {
    throw new SdmxParseError("Invalid SDMX-JSON: missing structure or dataSets");
  }

  const dataSetDims = readDimensions(structure.dimensions?.dataSet);
  const seriesDims = readDimensions(structure.dimensions?.series);
  const obsDims = readDimensions(structure.dimensions?.observation);
  if (dataSetDims.length === 0 && seriesDims.length === 0 && obsDims.length === 0) {
    throw new SdmxParseError("Invalid SDMX-JSON: structure contains no dimensions");
  }

  const constantDs = extractConstantDatasetDims(dataSetDims);

  const provenance: SdmxProvenance = {
    provider: meta.provider.trim(),
    datasetId: meta.datasetId.trim(),
    sourceUrl: meta.sourceUrl.trim(),
    licenseId: meta.licenseId.trim(),
    fetchedAt: meta.fetchedAt ?? new Date().toISOString(),
    contentSha256: createHash("sha256").update(serialized).digest("hex"),
    parserVersion: SDMX_PARSER_VERSION,
  };

  const dataSet = dataSets[0] as Record<string, any>;
  const observations: SdmxObservation[] = [];
  const seenSeries = new Set<string>();
  let skippedMissing = 0;
  let truncated = false;

  // Case A: Flat observation map (e.g. Eurostat `observations: { "0:1:2": [3.1] }`)
  if (dataSet.observations && typeof dataSet.observations === "object") {
    for (const [key, rawArr] of Object.entries(dataSet.observations)) {
      if (observations.length >= maxObservations) {
        truncated = true;
        break;
      }
      const rawVal = Array.isArray(rawArr) ? rawArr[0] : rawArr;
      if (rawVal === null || rawVal === undefined || typeof rawVal !== "number" || !Number.isFinite(rawVal)) {
        skippedMissing += 1;
        continue;
      }
      const indices = parseKeyIndices(key, obsDims.length);
      if (!indices) {
        skippedMissing += 1;
        continue;
      }
      const extracted = extractValueAndDims(indices, obsDims);
      if (!extracted) {
        skippedMissing += 1;
        continue;
      }
      const seriesKey = `${provenance.datasetId}:${[...constantDs.seriesParts, ...extracted.seriesParts].join("|")}`;
      seenSeries.add(seriesKey);
      observations.push({
        seriesKey,
        period: extracted.period,
        value: rawVal,
        dimensions: { ...constantDs.dimensions, ...extracted.dimensions },
        dimensionLabels: { ...constantDs.dimensionLabels, ...extracted.dimensionLabels },
        provenance,
      });
    }
  }

  // Case B: Series-grouped observation map (e.g. OECD/ECB `series: { "0:1": { observations: { "0": [2.4] } } }`)
  if (dataSet.series && typeof dataSet.series === "object" && !truncated) {
    for (const [sKey, sObj] of Object.entries<any>(dataSet.series)) {
      const sIndices = parseKeyIndices(sKey, seriesDims.length);
      if (!sIndices) {
        skippedMissing += 1;
        continue;
      }
      const sExtracted = extractValueAndDims(sIndices, seriesDims);
      if (!sExtracted) {
        skippedMissing += 1;
        continue;
      }
      const sObservations = sObj?.observations;
      if (!sObservations || typeof sObservations !== "object") continue;

      for (const [oKey, rawArr] of Object.entries(sObservations)) {
        if (observations.length >= maxObservations) {
          truncated = true;
          break;
        }
        const rawVal = Array.isArray(rawArr) ? rawArr[0] : rawArr;
        if (rawVal === null || rawVal === undefined || typeof rawVal !== "number" || !Number.isFinite(rawVal)) {
          skippedMissing += 1;
          continue;
        }
        const oIndices = parseKeyIndices(oKey, obsDims.length);
        if (!oIndices) {
          skippedMissing += 1;
          continue;
        }
        const oExtracted = extractValueAndDims(oIndices, obsDims);
        if (!oExtracted) {
          skippedMissing += 1;
          continue;
        }
        const period = oExtracted.period || sExtracted.period;
        const seriesKey = `${provenance.datasetId}:${[...constantDs.seriesParts, ...sExtracted.seriesParts, ...oExtracted.seriesParts].join("|")}`;
        seenSeries.add(seriesKey);
        observations.push({
          seriesKey,
          period,
          value: rawVal,
          dimensions: { ...constantDs.dimensions, ...sExtracted.dimensions, ...oExtracted.dimensions },
          dimensionLabels: { ...constantDs.dimensionLabels, ...sExtracted.dimensionLabels, ...oExtracted.dimensionLabels },
          provenance,
        });
      }
      if (truncated) break;
    }
  }

  return {
    version,
    observations,
    skippedMissing,
    truncated,
    seriesCount: seenSeries.size,
    provenance,
  };
}
