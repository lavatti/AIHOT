// Thin local stdio-bridge for MCP clients without native Streamable HTTP Bearer auth.
// Strictly HTTP-only: never imports @aihot/backend/db or reads DATABASE_URL / pg-boss.
import readline from "node:readline";

const endpoint = process.env.ADMIN_MCP_URL?.trim() || "http://127.0.0.1:13001/api/admin/mcp";
const token = process.env.ADMIN_MCP_TOKEN?.trim();
if (!token) {
  console.error("ADMIN_MCP_TOKEN is required");
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let reqId: string | number | null | undefined;
  try {
    const parsed = JSON.parse(trimmed) as { id?: string | number | null };
    reqId = parsed.id;
  } catch {
    reqId = null;
  }
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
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
          if (payload) process.stdout.write(`${payload}\n`);
        }
      }
      return;
    }
    process.stdout.write(`${text}\n`);
  } catch (error) {
    if (reqId !== undefined) {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(error) }, id: reqId })}\n`);
    }
  }
});
