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
    const text = await res.text();
    process.stdout.write(`${text.trim()}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(error) }, id: null })}\n`);
  }
});
