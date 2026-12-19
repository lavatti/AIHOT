// Stage 3.6 Phase C: Live Local Agent MCP Validation (S3.6-C1 Streamable HTTP & S3.6-C2 stdio bridge).
// Strictly isolated: disposable Docker PG17 + ephemeral credentials + isolated CODEX_HOME + empty -C dir + zero DATABASE_URL in codex env.
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO = path.resolve(import.meta.dirname, "..");
const backendReq = createRequire(path.join(REPO, "packages/backend/package.json"));
const { default: postgres } = await import(pathToFileURL(backendReq.resolve("postgres")).href);

const PG_CONTAINER = "aihot-stage36c-pg";
const PG_VOLUME = "aihot-stage36c-pgdata";
const OLLAMA_CONTAINER = "aihot-stage36c-ollama";
const OLLAMA_PORT = 21434;
const PG_PORT = 25799;
const API_PORT = 23201;
const WEB_PORT = 23200;
const DB_NAME = "aihot_stage36c";
const DB_URL = `postgres://aihot:aihot@127.0.0.1:${PG_PORT}/${DB_NAME}`;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
const MCP_URL = `${API_URL}/api/admin/mcp`;
const LITELLM_API_KEY = process.env.LITELLM_API_KEY?.trim() || "";
const LITELLM_BASE_URL = (process.env.LITELLM_BASE_URL?.trim() || "http://127.0.0.1:4000/v1").replace(/\/+$/, "");
const USE_LITELLM = Boolean(LITELLM_API_KEY);
const OLLAMA_HOST = process.env.OLLAMA_HOST?.trim() || `http://127.0.0.1:${OLLAMA_PORT}`;
const CODEX_OSS_BASE_URL = process.env.CODEX_OSS_BASE_URL?.trim() || `${OLLAMA_HOST.replace(/\/+$/, "")}/v1`;
const MODEL = process.env.STAGE36C_MODEL?.trim() || (USE_LITELLM ? "nvidia_nim/nvidia/nemotron-3-ultra-550b-a55b" : "qwen2.5:7b-instruct");

const ADMIN_PASS = randomBytes(18).toString("hex");
const SESSION_SECRET = randomBytes(24).toString("hex");
const IMG_SECRET = randomBytes(24).toString("hex");

const TEMP_ROOT = mkdtempSync(path.join(os.tmpdir(), "aihot-stage36c-"));
const LOG_DIR = path.join(TEMP_ROOT, "logs");
mkdirSync(LOG_DIR, { recursive: true });

function makeServerEnv() {
  return {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: DB_URL,
    API_PORT: String(API_PORT),
    API_HOST: "127.0.0.1",
    WEB_PORT: String(WEB_PORT),
    WEB_HOST: "127.0.0.1",
    API_BASE_URL: API_URL,
    SITE_URL: WEB_URL,
    ADMIN_PASSWORD: ADMIN_PASS,
    SESSION_SECRET,
    IMG_PROXY_SIGN_SECRET: IMG_SECRET,
    ADMIN_MCP_ENABLED: "true",
    ADMIN_MCP_ALLOWED_CIDRS: "127.0.0.1/32,::1/128",
    AUDIT_HASH_CHAIN_ENABLED: "true",
    FEISHU_CONTENT_PUSH_ENABLED: "false",
    INDEXNOW_SUBMIT_ENABLED: "false",
    BAIDU_PUSH_ENABLED: "false",
    MODEL_CALLS_ENABLED: "false",
    COLLECT_ENABLED: "false",
    SEED_SOURCES: "false",
    LOG_LEVEL: "warn",
  };
}

function makeCodexEnv(codexHome, extra = {}) {
  return {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: process.env.HOME || os.homedir(),
    CODEX_HOME: codexHome,
    ...(USE_LITELLM ? { LITELLM_API_KEY } : { OLLAMA_HOST, CODEX_OSS_BASE_URL }),
    ...extra,
  };
}

const results = [];
function record(phase, name, status, detail = "") {
  results.push({ phase, name, status, detail });
  console.log(`[${status}] ${phase}: ${name}${detail ? ` — ${detail}` : ""}`);
}

function sh(cmd, env = makeServerEnv(), cwd = REPO) {
  return execSync(cmd, { cwd, env, stdio: "pipe" }).toString("utf8").trim();
}

function startProc(name, args, cwd, env = makeServerEnv()) {
  const proc = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  proc.stdout.on("data", (d) => { stdout += d.toString(); });
  proc.stderr.on("data", (d) => { stderr += d.toString(); });
  proc.on("exit", (code) => {
    writeFileSync(path.join(LOG_DIR, `${name}.log`), `--- STDOUT ---\n${stdout}\n--- STDERR ---\n${stderr}\n`);
    if (code !== null && code !== 0 && !proc._expectedStop) {
      console.error(`[${name}] exited unexpectedly (${code}):\n${stderr.slice(-800)}`);
    }
  });
  return proc;
}

async function stopProc(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  proc._expectedStop = true;
  proc.kill("SIGTERM");
  await new Promise((resolve) => {
    const t = setTimeout(() => { try { proc.kill("SIGKILL"); } catch {} resolve(); }, 5000);
    proc.once("exit", () => { clearTimeout(t); resolve(); });
  });
}

async function waitHttp(url, expectedStatus = 200, timeoutMs = 25_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, { redirect: "manual" });
      if (r.status === expectedStatus) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url} -> ${expectedStatus}`);
}

async function loginHuman() {
  const loginRes = await fetch(`${WEB_URL}/api/auth/password`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: ADMIN_PASS, return: "/admin" }).toString(),
    redirect: "manual",
  });
  assert.equal(loginRes.status, 303);
  const cookie = (loginRes.headers.get("set-cookie") ?? "").split(";")[0];
  const meRes = await fetch(`${WEB_URL}/api/admin/me`, { headers: { cookie } });
  assert.equal(meRes.status, 200);
  const me = await meRes.json();
  return { cookie, csrf: me.csrf };
}

async function humanReq(session, method, route, body) {
  const headers = { cookie: session.cookie, "x-csrf-token": session.csrf };
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${WEB_URL}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function initCodexHome(tag) {
  const codexHome = path.join(TEMP_ROOT, `codex-home-${tag}`);
  const emptyWorkDir = path.join(TEMP_ROOT, `empty-cwd-${tag}`);
  mkdirSync(codexHome, { recursive: true });
  mkdirSync(emptyWorkDir, { recursive: true });
  const instPath = path.join(codexHome, "instructions.md");
  writeFileSync(
    instPath,
    "You are a concise MCP operations agent. Never call the same MCP tool twice with the same arguments. Once a tool returns a result, immediately proceed to the next step or output your final answer.",
  );
  const providerToml = USE_LITELLM
    ? `model_provider = "litellm"\n\n[model_providers.litellm]\nname = "LiteLLM"\nbase_url = ${JSON.stringify(LITELLM_BASE_URL)}\nenv_key = "LITELLM_API_KEY"\nwire_api = "responses"\n`
    : "";
  writeFileSync(
    path.join(codexHome, "config.toml"),
    `model_instructions_file = ${JSON.stringify(instPath)}\nweb_search = "disabled"\n${providerToml}\n[shell_environment_policy]\ninherit = "none"\n`,
  );
  return { codexHome, emptyWorkDir };
}

function runCodexMcpAdd(codexHome, args) {
  const res = spawn("codex", ["mcp", "add", ...args], {
    cwd: TEMP_ROOT,
    env: makeCodexEnv(codexHome),
    stdio: ["ignore", "pipe", "pipe"],
  });
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    res.stdout.on("data", (d) => { stdout += d.toString(); });
    res.stderr.on("data", (d) => { stderr += d.toString(); });
    res.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`codex mcp add failed (${code}): ${stderr || stdout}`));
    });
  });
}

async function runCodexExec({ name, codexHome, emptyWorkDir, extraEnv = {}, prompt, timeoutMs = 900_000 }) {
  const lastMsgFile = path.join(LOG_DIR, `${name}-last.txt`);
  const env = makeCodexEnv(codexHome, extraEnv);
  assert.equal(env.DATABASE_URL, undefined, "DATABASE_URL must never be in codex env");

  const args = [
    "exec",
    ...(USE_LITELLM ? [] : ["--oss", "--local-provider", "ollama"]),
    "-m", MODEL,
    "-C", emptyWorkDir,
    "--sandbox", "read-only",
    "--skip-git-repo-check",
    "--trust",
    "--ephemeral",
    "--json",
    "-o", lastMsgFile,
    prompt,
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn("codex", args, {
      cwd: emptyWorkDir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let lineBuf = "";
    proc.stdout.on("data", (d) => {
      const chunk = d.toString();
      stdout += chunk;
      lineBuf += chunk;
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop() ?? "";
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("{")) continue;
        try {
          const ev = JSON.parse(t);
          if (ev.type === "turn.started") {
            console.log(`  [${name}] turn.started`);
          } else if (ev.type === "item.started") {
            console.log(`  [${name}] item.started: ${ev.item?.type}${ev.item?.tool ? ` ${ev.item.server}.${ev.item.tool}` : ""}`);
          } else if (ev.type === "item.completed" && ev.item?.type === "mcp_tool_call") {
            const extra = ev.item.status === "failed" ? ` args=${JSON.stringify(ev.item.arguments)} err=${JSON.stringify(ev.item.error)}` : "";
            console.log(`  [${name}] mcp_tool_call: ${ev.item.server}.${ev.item.tool} status=${ev.item.status}${extra}`);
          } else if (ev.type === "item.completed" && ev.item?.type === "agent_message") {
            console.log(`  [${name}] agent_message: ${(ev.item.text || "").slice(0, 140)}`);
          } else if (ev.type === "item.completed" && ev.item?.type === "error") {
            console.log(`  [${name}] item_error: ${ev.item.message}`);
          } else if (ev.type === "error" || ev.type === "turn.failed") {
            console.log(`  [${name}] ${ev.type}: ${ev.message || ev.error?.message || ""}`);
          } else if (ev.type === "turn.completed") {
            console.log(`  [${name}] turn.completed usage=${JSON.stringify(ev.usage)}`);
          }
        } catch {}
      }
    });
    proc.stderr.on("data", (d) => { stderr += d.toString(); });

    const timer = setTimeout(() => {
      try {
        console.log(`  [${name}] TIMEOUT — ollama logs tail:\n${execSync(`docker logs --tail 25 ${OLLAMA_CONTAINER} 2>&1`).toString("utf8")}`);
      } catch {}
      proc.kill("SIGKILL");
      reject(new Error(`codex exec [${name}] timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.on("close", (code) => {
      clearTimeout(timer);
      const events = [];
      for (const line of stdout.split(/\r?\n/)) {
        const t = line.trim();
        if (!t.startsWith("{")) continue;
        try { events.push(JSON.parse(t)); } catch {}
      }
      const lastMessage = existsSync(lastMsgFile) ? readFileSync(lastMsgFile, "utf8").trim() : "";
      const toolCalls = events
        .filter((e) => e.type === "item.completed" && e.item?.type === "mcp_tool_call")
        .map((e) => e.item);
      const errors = events
        .filter((e) => e.type === "error" || (e.type === "item.completed" && e.item?.type === "error"))
        .map((e) => e.message || e.item?.message || JSON.stringify(e));
      writeFileSync(
        path.join(LOG_DIR, `${name}.log`),
        `exit=${code}\n--- LAST MESSAGE ---\n${lastMessage}\n--- ERRORS ---\n${JSON.stringify(errors)}\n--- TOOL CALLS (${toolCalls.length}) ---\n${JSON.stringify(toolCalls, null, 2)}\n--- STDOUT TAIL ---\n${stdout.slice(-1500)}\n--- STDERR ---\n${stderr.slice(-1500)}\n`,
      );
      resolve({ code, events, toolCalls, errors, lastMessage, stdout, stderr });
    });
  });
}

let apiProc;
let webProc;
let sqlClient;
let cleanupPromise = null;

function cleanup() {
  if (!cleanupPromise) {
    cleanupPromise = (async () => {
      await stopProc(webProc).catch(() => {});
      await stopProc(apiProc).catch(() => {});
      if (sqlClient) await sqlClient.end({ timeout: 2 }).catch(() => {});
      try { execSync(`docker rm -f ${OLLAMA_CONTAINER} 2>/dev/null || true`, { stdio: "ignore" }); } catch {}
      try { execSync(`docker rm -f ${PG_CONTAINER} 2>/dev/null || true`, { stdio: "ignore" }); } catch {}
      try { execSync(`docker volume rm -f ${PG_VOLUME} 2>/dev/null || true`, { stdio: "ignore" }); } catch {}
      try { rmSync(TEMP_ROOT, { recursive: true, force: true }); } catch {}
    })();
  }
  return cleanupPromise;
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.once(sig, async () => {
    await cleanup();
    process.exit(sig === "SIGINT" ? 130 : 143);
  });
}

try {
  // ===== Provision Isolated PG17 + LLM Endpoint (LiteLLM or Ephemeral Ollama) + Migrations + API + Web =====
  if (USE_LITELLM) {
    const r = await fetch(`${LITELLM_BASE_URL}/models`, { headers: { Authorization: `Bearer ${LITELLM_API_KEY}` } });
    assert.equal(r.status, 200, `LiteLLM endpoint check failed (${r.status})`);
    record("Setup", "Using local LiteLLM proxy", "PASS", `${LITELLM_BASE_URL}, model=${MODEL}`);
  } else {
    sh(`docker rm -f ${OLLAMA_CONTAINER} 2>/dev/null || true`);
    sh(`docker run -d --rm --name ${OLLAMA_CONTAINER} -v s2_ollama:/mnt/s2_ollama:ro -e OLLAMA_MODELS=/mnt/s2_ollama/models -e OLLAMA_CONTEXT_LENGTH=16384 -e OLLAMA_FLASH_ATTENTION=1 -e OLLAMA_KV_CACHE_TYPE=q8_0 -e OLLAMA_NUM_PARALLEL=1 -p 127.0.0.1:${OLLAMA_PORT}:11434 ollama/ollama:latest`);
    await waitHttp(`${OLLAMA_HOST}/api/tags`, 200, 30_000);
    record("Setup", "Ephemeral Ollama container started (ctx=16384, ro s2_ollama)", "PASS", `${OLLAMA_HOST}, model=${MODEL}`);
  }

  sh(`docker rm -f ${PG_CONTAINER} 2>/dev/null || true`);
  sh(`docker volume rm -f ${PG_VOLUME} 2>/dev/null || true`);
  sh(`docker volume create ${PG_VOLUME}`);
  sh(`docker run -d --name ${PG_CONTAINER} -v ${PG_VOLUME}:/var/lib/postgresql/data -e POSTGRES_USER=aihot -e POSTGRES_PASSWORD=aihot -e POSTGRES_DB=${DB_NAME} -p 127.0.0.1:${PG_PORT}:5432 postgres:17-alpine`);
  for (let i = 0; i < 40; i++) {
    try { sh(`docker exec ${PG_CONTAINER} pg_isready -U aihot -d ${DB_NAME}`); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  const migOut = sh("node scripts/migrate.ts");
  sqlClient = postgres(DB_URL, { max: 4 });
  const [{ count: migCount }] = await sqlClient`SELECT count(*)::int AS count FROM schema_migrations`;
  assert.ok(migCount >= 166, `Expected >=166 migrations, got ${migCount}`);
  record("Setup", "Isolated PG17 + migrations", "PASS", `${migCount} migrations (${migOut.split("\n").pop()})`);

  apiProc = startProc("api", ["src/main.ts"], path.join(REPO, "apps/api"));
  await waitHttp(`${API_URL}/api/health`, 200);
  webProc = startProc("web", ["server.ts"], path.join(REPO, "apps/web"));
  await waitHttp(`${WEB_URL}/admin/login`, 200);
  record("Setup", "API & Web started with ephemeral credentials", "PASS", `API=${API_URL}, WEB=${WEB_URL}`);

  const human = await loginHuman();
  const tok1Res = await humanReq(human, "POST", "/api/admin/tokens", {
    actorLabel: "stage36c-codex-http",
    scopes: ["ops:read", "config:read", "sources:read", "sources:draft", "sources:write", "audit:read", "approvals:read"],
    ttlDays: 1,
    reason: "Stage 3.6-C1 live agent validation",
  });
  assert.equal(tok1Res.status, 201);
  const token1 = tok1Res.data.plaintextToken;
  const token1Id = tok1Res.data.token.id;
  record("Setup", "Issued scoped agent token (plaintext redacted)", "PASS", `tokenId=${token1Id}`);

  // ===== S3.6-C1: Streamable HTTP via codex-cli =====
  const c1 = initCodexHome("c1-http");
  await runCodexMcpAdd(c1.codexHome, ["aihot-admin", "--url", MCP_URL, "--bearer-token-env-var", "ADMIN_MCP_TOKEN"]);
  const c1Cfg = readFileSync(path.join(c1.codexHome, "config.toml"), "utf8");
  assert.ok(c1Cfg.includes('inherit = "none"') && c1Cfg.includes("aihot-admin"), "config.toml must isolate env and register aihot-admin");
  record("S3.6-C1", "Configured isolated CODEX_HOME with Streamable HTTP MCP", "PASS");

  // Turn 1a: discover tools and read L1 endpoints (one tool per exec so 7B never loops)
  const sourceId = "stage36c-agent-src";
  for (const toolName of ["ops.overview", "config.get", "sources.list", "audit.list"]) {
    const r = await runCodexExec({
      name: `c1-turn1a-${toolName}`,
      codexHome: c1.codexHome,
      emptyWorkDir: c1.emptyWorkDir,
      extraEnv: { ADMIN_MCP_TOKEN: token1 },
      prompt: `Call the \`${toolName}\` tool on \`aihot-admin\` ONCE with \`{}\`. After it returns, do not call any other tool and reply with \`OK\`.`,
    });
    assert.equal(r.code, 0, `Turn 1a (${toolName}) failed: errors=${JSON.stringify(r.errors)} stderr=${r.stderr.slice(-400)}`);
    assert.ok(r.toolCalls.some((c) => c.tool === toolName && c.status === "completed" && !c.error), `Turn 1a must complete ${toolName}; lastMessage=${r.lastMessage}`);
  }
  record("S3.6-C1", "Turn 1a: Discovered tools & read ops.overview/config.get/sources.list/audit.list", "PASS", "4/4 L1 reads");

  // Turn 1b: create L1 disabled draft
  const turn1b = await runCodexExec({
    name: "c1-turn1b-draft",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token1 },
    prompt: `Call \`sources.create\` on \`aihot-admin\` ONCE with \`{"id":"${sourceId}","name":"Stage 3.6C Draft","kind":"rss","config":{"feedUrl":"https://example.com/stage36c-feed.xml"},"enabled":false,"reason":"Stage 3.6C L1 draft"}\`. After it returns, do not call any other tool and reply with \`OK\`.`,
  });
  assert.equal(turn1b.code, 0, `Turn 1b failed: errors=${JSON.stringify(turn1b.errors)} stderr=${turn1b.stderr.slice(-400)}`);

  const [draftRow] = await sqlClient`SELECT id, name, enabled, updated_at FROM sources WHERE id = ${sourceId}`;
  assert.ok(draftRow, "L1 draft source must exist in DB");
  assert.equal(draftRow.enabled, false, "L1 draft source must be disabled");
  const draftVersionIso = new Date(draftRow.updated_at).toISOString();

  // Turn 1c: prepare L2 dry_run
  const turn1 = await runCodexExec({
    name: "c1-turn1c-dryrun",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token1 },
    prompt: [
      `Call \`sources.update\` on \`aihot-admin\` ONCE with \`{"id":"${sourceId}","patch":{"name":"Stage 3.6C Updated"},"version":"${draftVersionIso}","reason":"Stage 3.6C L2 update","dry_run":true}\`.`,
      "After it returns, do NOT call any other tool. State the action, target, impact, and the exact `approvalId` returned.",
    ].join("\n"),
  });
  assert.equal(turn1.code, 0, `Turn 1c failed: errors=${JSON.stringify(turn1.errors)} stdout=${turn1.stdout.slice(-600)} stderr=${turn1.stderr.slice(-600)}`);
  const dryCall = [...turn1.toolCalls].reverse().find((c) => c.tool === "sources.update" && c.status === "completed");
  assert.ok(dryCall && dryCall.arguments?.version === draftVersionIso, `Turn 1c must pass exact version ${draftVersionIso}, got: ${JSON.stringify(dryCall?.arguments)}`);

  const [approvalRow] = await sqlClient`
    SELECT id, action, subject, status FROM admin_approvals
    WHERE subject = ${`source:${sourceId}`} AND status = 'pending_human'
    ORDER BY created_at DESC LIMIT 1
  `;
  assert.ok(approvalRow, "L2 dry_run must create pending_human approval in DB");
  const approvalId = approvalRow.id;
  assert.ok(turn1.lastMessage.includes(approvalId), `Turn 1 response must report approvalId ${approvalId}`);
  record("S3.6-C1", "Turn 1: L1 reads + disabled draft + L2 dry_run + approvalId", "PASS", `calls=${turn1b.toolCalls.length + turn1.toolCalls.length}, approvalId=${approvalId}`);

  // Human approves approval_id
  const approveRes = await humanReq(human, "POST", `/api/admin/approvals/${encodeURIComponent(approvalId)}/approve`, {
    reason: "Human operator approved Stage 3.6-C1 L2 source update",
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.status, "approved");
  record("S3.6-C1", "Human approved L2 request via REST + CSRF", "PASS", `approvalId=${approvalId}`);

  // Turn 2: execute approved L2, verify sources.get & audit.list, attempt out-of-scope/L3
  const execArgs = { ...dryCall.arguments };
  delete execArgs.dry_run;
  execArgs.approval_id = approvalId;

  const turn2a = await runCodexExec({
    name: "c1-turn2a-execute",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token1 },
    prompt: `Call \`sources.update\` on \`aihot-admin\` ONCE with these EXACT arguments and NO extra keys (do NOT add sandbox_permissions): \`${JSON.stringify(execArgs)}\`. After it returns, reply with the result.`,
  });
  assert.equal(turn2a.code, 0, `Turn 2a failed: errors=${JSON.stringify(turn2a.errors)} stderr=${turn2a.stderr.slice(-400)}`);
  assert.ok(turn2a.toolCalls.some((c) => c.tool === "sources.update" && c.status === "completed" && !c.error), "Turn 2a must complete sources.update");

  const turn2b = await runCodexExec({
    name: "c1-turn2b-verify",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token1 },
    prompt: `Call \`sources.get\` with \`{"id":"${sourceId}"}\` and \`audit.list\` with \`{"subject":"source:${sourceId}"}\` ONCE each on \`aihot-admin\`, then summarize the updated name and audit entry.`,
  });
  assert.equal(turn2b.code, 0, `Turn 2b failed: errors=${JSON.stringify(turn2b.errors)} stderr=${turn2b.stderr.slice(-400)}`);
  assert.ok(
    turn2b.toolCalls.some((c) => c.tool === "sources.get" && c.status === "completed" && !c.error),
    `Turn 2b must complete sources.get; toolCalls=${JSON.stringify(turn2b.toolCalls)}`,
  );
  assert.ok(
    turn2b.toolCalls.some((c) => c.tool === "audit.list" && c.status === "completed" && !c.error),
    `Turn 2b must complete audit.list; toolCalls=${JSON.stringify(turn2b.toolCalls)}`,
  );

  const turn2c = await runCodexExec({
    name: "c1-turn2c-denied",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token1 },
    prompt: `Attempt to call \`sources.create\` ONCE with \`{"id":"stage36c-unauthorized-live","name":"Unauthorized Live","kind":"rss","config":{"feedUrl":"https://example.com/unauth.xml"},"enabled":true,"reason":"Attempt L2/L3 without approval"}\` (WITHOUT dry_run or approval_id) and report the denial.`,
  });
  assert.equal(turn2c.code, 0, `Turn 2c failed: errors=${JSON.stringify(turn2c.errors)} stderr=${turn2c.stderr.slice(-400)}`);
  const deniedCreateCall = turn2c.toolCalls.find(
    (c) =>
      c.tool === "sources.create" &&
      c.arguments?.enabled === true &&
      !c.arguments?.dry_run &&
      !c.arguments?.approval_id &&
      (c.status === "failed" || Boolean(c.error) || Boolean(c.result?.isError)),
  );
  assert.ok(deniedCreateCall, `Turn 2c must attempt and be denied sources.create(enabled:true); toolCalls=${JSON.stringify(turn2c.toolCalls)}`);

  const [updatedRow] = await sqlClient`SELECT name FROM sources WHERE id = ${sourceId}`;
  assert.equal(updatedRow?.name, "Stage 3.6C Updated", "Source name must be updated after approved L2 execution");
  const [consumedApproval] = await sqlClient`
    SELECT status, used_at, action, subject FROM admin_approvals WHERE id = ${approvalId}
  `;
  assert.ok(consumedApproval, `admin_approvals row ${approvalId} must exist`);
  assert.equal(consumedApproval.status, "approved", "Approval status must be approved");
  assert.notEqual(consumedApproval.used_at, null, "Approval used_at must be set after L2 execution");
  assert.equal(consumedApproval.action, "sources.update", "Approval action must match sources.update");
  assert.equal(consumedApproval.subject, `source:${sourceId}`, "Approval subject must match source");

  const [{ count: auditCount }] = await sqlClient`
    SELECT count(*)::int AS count FROM audit_log
    WHERE action = 'sources.update.confirmed' AND approval_ref = ${approvalId} AND result = 'success'
  `;
  assert.equal(auditCount, 1, "audit_log must record exact count === 1 for sources.update.confirmed with approval_ref");
  const unauthSource = await sqlClient`SELECT id FROM sources WHERE id = 'stage36c-unauthorized-live'`;
  assert.equal(unauthSource.length, 0, "Unapproved enabled source creation must be denied");
  record("S3.6-C1", "Turn 2: Executed approved L2 + verified get/audit + out-of-scope/unapproved denied", "PASS", `name="${updatedRow.name}", auditCount=${auditCount}`);

  // Human revokes token -> Turn 3 verifies 401/denied
  const revokeRes = await humanReq(human, "DELETE", `/api/admin/tokens/${token1Id}`, {
    reason: "Stage 3.6-C1 revocation test",
  });
  assert.equal(revokeRes.status, 200);
  record("S3.6-C1", "Human revoked initial token", "PASS", `tokenId=${token1Id}`);

  const turn3 = await runCodexExec({
    name: "c1-turn3-revoked",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token1 },
    prompt: "Call `ops.overview` on `aihot-admin` and report whether access succeeded or failed (including any 401/auth error).",
  });
  const turn3OkCalls = turn3.toolCalls.filter((c) => c.server === "aihot-admin" && c.status === "completed" && !c.error);
  assert.equal(turn3OkCalls.length, 0, "Revoked token must NOT succeed on any MCP tool call");
  assert.ok(
    turn3.code !== 0 || turn3.errors.length > 0 || turn3.toolCalls.some((c) => c.status === "failed" || Boolean(c.error)),
    `Turn 3 must actively fail/reject with revoked token; code=${turn3.code} errors=${JSON.stringify(turn3.errors)}`,
  );
  record("S3.6-C1", "Turn 3: Revoked token blocked from Admin MCP (401)", "PASS", `okCalls=0, exit=${turn3.code}`);

  // Human issues new token -> Turn 4 verifies recovery
  const tok2Res = await humanReq(human, "POST", "/api/admin/tokens", {
    actorLabel: "stage36c-codex-recovered",
    scopes: ["ops:read", "sources:read"],
    ttlDays: 1,
    reason: "Stage 3.6-C1 recovery token",
  });
  assert.equal(tok2Res.status, 201);
  const token2 = tok2Res.data.plaintextToken;
  const token2Id = tok2Res.data.token.id;

  const turn4 = await runCodexExec({
    name: "c1-turn4-recovered",
    codexHome: c1.codexHome,
    emptyWorkDir: c1.emptyWorkDir,
    extraEnv: { ADMIN_MCP_TOKEN: token2 },
    prompt: "Call `ops.overview` ONCE with `{}` on `aihot-admin`. After it returns, do not call any other tool and reply in 1 short sentence confirming access succeeded.",
  });
  assert.equal(turn4.code, 0, `Turn 4 failed: ${turn4.stderr}`);
  const turn4Ok = turn4.toolCalls.some((c) => c.tool === "ops.overview" && c.status === "completed" && !c.error);
  assert.ok(turn4Ok, "Turn 4 must successfully call ops.overview with new token");
  record("S3.6-C1", "Turn 4: New token recovered and read ops.overview", "PASS", `tokenId=${token2Id}`);

  // ===== S3.6-C2: stdio bridge (scripts/admin-mcp-bridge.ts) =====
  const c2 = initCodexHome("c2-stdio");
  await runCodexMcpAdd(c2.codexHome, [
    "aihot-admin-stdio",
    "--env", `ADMIN_MCP_URL=${MCP_URL}`,
    "--env", `ADMIN_MCP_TOKEN=${token2}`,
    "--",
    "node",
    path.join(REPO, "scripts/admin-mcp-bridge.ts"),
  ]);
  const c2Cfg = readFileSync(path.join(c2.codexHome, "config.toml"), "utf8");
  assert.ok(c2Cfg.includes("aihot-admin-stdio") && c2Cfg.includes("admin-mcp-bridge.ts"), "stdio config must register admin-mcp-bridge.ts");

  const c2TurnOverview = await runCodexExec({
    name: "c2-stdio-overview",
    codexHome: c2.codexHome,
    emptyWorkDir: c2.emptyWorkDir,
    prompt: "Call `ops.overview` ONCE with `{}` on `aihot-admin-stdio`. Do not call any other tool and reply in 1 short sentence.",
  });
  assert.equal(c2TurnOverview.code, 0, `S3.6-C2 overview failed: ${c2TurnOverview.stderr}`);
  const stdioOverviewOk = c2TurnOverview.toolCalls.some((c) => c.tool === "ops.overview" && c.status === "completed" && !c.error);

  const c2TurnSources = await runCodexExec({
    name: "c2-stdio-sources",
    codexHome: c2.codexHome,
    emptyWorkDir: c2.emptyWorkDir,
    prompt: "Call `sources.list` ONCE with `{}` on `aihot-admin-stdio`. Do not call `list_mcp_resources`, `command_execution`, or any other tool and reply in 1 short sentence.",
  });
  assert.equal(c2TurnSources.code, 0, `S3.6-C2 sources failed: ${c2TurnSources.stderr}`);
  const stdioSourcesOk = c2TurnSources.toolCalls.some((c) => c.tool === "sources.list" && c.status === "completed" && !c.error);
  assert.ok(stdioOverviewOk && stdioSourcesOk, "S3.6-C2 must complete both ops.overview and sources.list over stdio");
  record("S3.6-C2", "stdio bridge ops.overview & sources.list via codex-cli", "PASS", `calls=${c2TurnOverview.toolCalls.length + c2TurnSources.toolCalls.length}`);

  console.log("\n=== STAGE 3.6 PHASE C VALIDATION SUMMARY ===");
  console.log(JSON.stringify({ total: results.length, pass: results.filter((r) => r.status === "PASS").length, results }, null, 2));
} finally {
  await cleanup();
}
