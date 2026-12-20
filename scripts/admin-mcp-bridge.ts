// Thin local stdio-bridge for MCP clients without native Streamable HTTP Bearer auth.
// Strictly HTTP-only: never imports @aihot/backend/db or reads DATABASE_URL / pg-boss.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

function loadFallbackEnv(): Record<string, string> {
  const envFile = process.env.ADMIN_MCP_ENV_FILE?.trim() || path.join(os.homedir(), ".config", "aihot-admin-mcp.env");
  const out: Record<string, string> = {};
  try {
    if (!fs.existsSync(envFile)) return out;
    for (const raw of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim().replace(/^export\s+/, "");
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (k) out[k] = v;
    }
  } catch {}
  return out;
}

const fallback = !process.env.ADMIN_MCP_TOKEN?.trim() ? loadFallbackEnv() : {};
const endpoint = process.env.ADMIN_MCP_URL?.trim() || fallback.ADMIN_MCP_URL || "http://127.0.0.1:13001/api/admin/mcp";
const token = process.env.ADMIN_MCP_TOKEN?.trim() || fallback.ADMIN_MCP_TOKEN;
if (!token) {
  console.error("ADMIN_MCP_TOKEN is required (env or ~/.config/aihot-admin-mcp.env)");
  process.exit(1);
}

let negotiatedProtocolVersion: string | null = null;

function trackNegotiatedVersion(payload: string) {
  try {
    const res = JSON.parse(payload) as { result?: { protocolVersion?: unknown } };
    if (typeof res.result?.protocolVersion === "string" && res.result.protocolVersion) {
      negotiatedProtocolVersion = res.result.protocolVersion;
    }
  } catch {}
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let reqId: string | number | null | undefined;
  let parsedReq: { id?: string | number | null; method?: string; params?: Record<string, unknown> } | null = null;
  let metaProto: string | null = null;
  try {
    parsedReq = JSON.parse(trimmed) as { id?: string | number | null; method?: string; params?: Record<string, unknown> };
    reqId = parsedReq.id;
    const meta = parsedReq.params?._meta as Record<string, unknown> | undefined;
    if (typeof meta?.["io.modelcontextprotocol/protocolVersion"] === "string" && meta["io.modelcontextprotocol/protocolVersion"]) {
      metaProto = meta["io.modelcontextprotocol/protocolVersion"];
      negotiatedProtocolVersion = metaProto;
    }
  } catch {
    reqId = null;
  }
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    };
    if (metaProto) {
      headers["MCP-Protocol-Version"] = metaProto;
      if (reqId !== undefined && typeof parsedReq?.method === "string" && parsedReq.method) {
        headers["Mcp-Method"] = parsedReq.method;
      }
    } else if (parsedReq?.method !== "initialize" && negotiatedProtocolVersion) {
      headers["MCP-Protocol-Version"] = negotiatedProtocolVersion;
    }
    if (parsedReq?.method === "tools/call" && typeof parsedReq.params?.name === "string" && parsedReq.params.name) {
      headers["Mcp-Name"] = parsedReq.params.name;
    } else if (parsedReq?.method === "resources/read" && typeof parsedReq.params?.uri === "string" && parsedReq.params.uri) {
      headers["Mcp-Name"] = parsedReq.params.uri;
    }
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: trimmed,
    });
    const text = (await res.text()).trim();
    if (res.status === 202 || res.status === 204 || !text) {
      return;
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok) {
      if (reqId === undefined) return;
      let msg = res.statusText || `HTTP ${res.status}`;
      let codeName: string | undefined;
      try {
        const errBody = JSON.parse(text) as { jsonrpc?: string; detail?: string; title?: string; code?: string };
        if (errBody.jsonrpc === "2.0") {
          process.stdout.write(`${JSON.stringify(errBody)}\n`);
          return;
        }
        msg = errBody.detail || errBody.title || msg;
        codeName = errBody.code;
      } catch {
        msg = text || msg;
      }
      process.stdout.write(`${JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32000, message: msg, data: { status: res.status, code: codeName } },
        id: reqId,
      })}\n`);
      return;
    }
    if (contentType.includes("text/event-stream")) {
      for (const sseLine of text.split(/\r?\n/)) {
        if (sseLine.startsWith("data:")) {
          const payload = sseLine.slice(5).trim();
          if (payload) {
            trackNegotiatedVersion(payload);
            process.stdout.write(`${payload}\n`);
          }
        }
      }
      return;
    }
    trackNegotiatedVersion(text);
    process.stdout.write(`${text}\n`);
  } catch (error) {
    if (reqId !== undefined) {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(error) }, id: reqId })}\n`);
    }
  }
});
