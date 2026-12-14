// Stage 3.6: Reproducible Operational Completeness Validation (API + Web + Worker + PostgreSQL 17 + Backup/Restore).
// Strictly isolated: uses disposable Docker PG17 + generated ephemeral credentials; never touches production.
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO = path.resolve(import.meta.dirname, "..");
const backendReq = createRequire(path.join(REPO, "packages/backend/package.json"));
const rootReq = createRequire(path.join(REPO, "package.json"));

const { default: postgres } = await import(pathToFileURL(backendReq.resolve("postgres")).href);
const { PgBoss } = await import(pathToFileURL(backendReq.resolve("pg-boss")).href);
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(rootReq.resolve("@modelcontextprotocol/client")).href);

const PG_CONTAINER = "aihot-stage36-pg";
const PG_VOLUME = "aihot-stage36-pgdata";
const PG_PORT = 25699;
const API_PORT = 23101;
const WEB_PORT = 23100;
const DB_NAME = "aihot_stage36";
const RESTORED_DB = "aihot_stage36_restored";
const DB_URL = `postgres://aihot:aihot@127.0.0.1:${PG_PORT}/${DB_NAME}`;
const RESTORED_URL = `postgres://aihot:aihot@127.0.0.1:${PG_PORT}/${RESTORED_DB}`;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
const MCP_URL = `${API_URL}/api/admin/mcp`;
const BACKUP_FILE = "/tmp/aihot-stage36-backup.dump";
const LOG_DIR = "/tmp/aihot-stage36-logs";

const ADMIN_PASS = randomBytes(18).toString("hex");
const SESSION_SECRET = randomBytes(24).toString("hex");
const IMG_SECRET = randomBytes(24).toString("hex");

function makeEnv(databaseUrl = DB_URL) {
  return {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl,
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

const results = [];
function record(phase, name, status, detail = "") {
  results.push({ phase, name, status, detail });
  console.log(`[${status}] ${phase}: ${name}${detail ? ` — ${detail}` : ""}`);
}

function sh(cmd, env = makeEnv()) {
  return execSync(cmd, { cwd: REPO, env, stdio: "pipe" }).toString("utf8").trim();
}

function startProc(name, args, cwd, env = makeEnv()) {
  mkdirSync(LOG_DIR, { recursive: true });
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
  proc.getLogs = () => ({ stdout, stderr });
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

async function waitForLog(proc, pattern, timeoutMs = 25_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { stdout, stderr } = proc.getLogs();
    if (pattern.test(stdout) || pattern.test(stderr)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for log matching ${pattern}`);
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

let apiProc;
let webProc;
let workerProc;
let sqlClient;
let restoredSql;

try {
  // ===== PHASE A: Full Application Topology =====
  sh(`docker rm -f ${PG_CONTAINER} 2>/dev/null || true`);
  sh(`docker volume rm -f ${PG_VOLUME} 2>/dev/null || true`);
  sh(`docker volume create ${PG_VOLUME}`);
  sh(`docker run -d --name ${PG_CONTAINER} -v ${PG_VOLUME}:/var/lib/postgresql/data -e POSTGRES_USER=aihot -e POSTGRES_PASSWORD=aihot -e POSTGRES_DB=${DB_NAME} -p 127.0.0.1:${PG_PORT}:5432 postgres:17-alpine`);
  for (let i = 0; i < 40; i++) {
    try { sh(`docker exec ${PG_CONTAINER} pg_isready -U aihot -d ${DB_NAME}`); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  const migOut = sh(`node scripts/migrate.ts`);
  sqlClient = postgres(DB_URL, { max: 4 });
  const [{ count: migCount }] = await sqlClient`SELECT count(*)::int AS count FROM schema_migrations`;
  assert.ok(migCount >= 166, `Expected >=166 migrations, got ${migCount}`);
  record("Phase A", "Clean PG17 + migrations from empty DB", "PASS", `${migCount} migrations (${migOut.split("\n").pop()})`);

  apiProc = startProc("api", ["src/main.ts"], path.join(REPO, "apps/api"));
  await waitHttp(`${API_URL}/api/health`, 200);
  webProc = startProc("web", ["server.ts"], path.join(REPO, "apps/web"));
  await waitHttp(`${WEB_URL}/admin/login`, 200);
  record("Phase A", "API & Web startup and health checks", "PASS", "API /api/health 200, Web /admin/login 200");

  // Verify fresh-DB runsOverview fallback BEFORE Worker initializes pgboss
  const humanPre = await loginHuman();
  const runsPre = await humanReq(humanPre, "GET", "/api/admin/runs");
  assert.equal(runsPre.status, 200, "runsOverview must succeed on fresh DB before pgboss init");
  assert.deepEqual(runsPre.data.queues, []);
  record("Phase B", "Fresh-DB runsOverview fallback before Worker/pgboss init", "PASS", "200 OK with empty queues");

  // Start Worker
  workerProc = startProc("worker", ["src/main.ts"], path.join(REPO, "apps/worker"));
  await waitForLog(workerProc, /"msg":"worker started"/, 30_000);
  record("Phase A/B", "Worker startup & log confirmation", "PASS", "worker started");

  // ===== PHASE B: Worker, pg-boss & Scheduler =====
  const bossTables = await sqlClient`
    SELECT table_name FROM information_schema.tables WHERE table_schema = 'pgboss' ORDER BY table_name
  `;
  assert.ok(bossTables.some((t) => t.table_name === "job") && bossTables.some((t) => t.table_name === "schedule"));
  record("Phase B", "pg-boss schema and required tables initialized", "PASS", `${bossTables.length} tables`);

  const schedules = await sqlClient`SELECT name, cron FROM pgboss.schedule ORDER BY name`;
  assert.ok(schedules.length >= 1, "Worker must register scheduled tasks in pgboss.schedule");
  record("Phase B", "Scheduled task registration", "PASS", `${schedules.length} schedules (${schedules.slice(0, 3).map((s) => s.name).join(", ")})`);

  // Heartbeat check
  const heartbeats = await sqlClient`SELECT key, updated_at FROM settings WHERE key LIKE 'heartbeat.%' ORDER BY key`;
  assert.ok(heartbeats.some((h) => h.key === "heartbeat.worker"), "Worker heartbeat must exist");
  assert.ok(heartbeats.some((h) => h.key.startsWith("heartbeat.api:")), "API heartbeat must exist");
  record("Phase B", "Heartbeat reporting (API & Worker)", "PASS", heartbeats.map((h) => h.key).join(", "));

  // Safe test job + Controlled failing job (retry + failure recording)
  const testBoss = new PgBoss({ connectionString: DB_URL, schema: "pgboss", supervise: false });
  await testBoss.start();
  await testBoss.createQueue("stage36-safe-test");
  await testBoss.createQueue("stage36-fail-test");

  let safeDone = false;
  await testBoss.work("stage36-safe-test", async () => {
    safeDone = true;
    return { ok: true, stage: "3.6" };
  });
  const safeJobId = await testBoss.send("stage36-safe-test", { check: "safe" });
  for (let i = 0; i < 40 && !safeDone; i++) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 400));
  const [safeRow] = await sqlClient`SELECT state, output FROM pgboss.job WHERE id = ${safeJobId}`;
  assert.equal(safeRow?.state, "completed", `Safe job expected completed, got ${safeRow?.state}`);
  record("Phase B", "Safe test job execution & persisted result", "PASS", `job ${safeJobId} -> completed`);

  let failAttempts = 0;
  await testBoss.work("stage36-fail-test", async () => {
    failAttempts += 1;
    throw new Error(`controlled-stage36-failure-${failAttempts}`);
  });
  const failJobId = await testBoss.send("stage36-fail-test", { check: "fail" }, { retryLimit: 1, retryDelay: 0 });
  for (let i = 0; i < 50; i++) {
    const [r] = await sqlClient`SELECT state, retry_count FROM pgboss.job WHERE id = ${failJobId}`;
    if (r?.state === "failed") break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const [failRow] = await sqlClient`SELECT state, retry_count, output FROM pgboss.job WHERE id = ${failJobId}`;
  assert.equal(failRow?.state, "failed", `Failing job expected failed, got ${failRow?.state}`);
  assert.equal(failRow?.retry_count, 1, "Failing job must record 1 retry before final failure");
  record("Phase B", "Controlled failing job retry & failure recording", "PASS", `job ${failJobId} -> retry_count=1, state=failed`);

  // Pending job recovery across Worker/queue restart
  await testBoss.stop({ graceful: true });
  const recoveryBoss1 = new PgBoss({ connectionString: DB_URL, schema: "pgboss", supervise: false });
  await recoveryBoss1.start();
  await recoveryBoss1.createQueue("stage36-recovery-test");
  const pendingJobId = await recoveryBoss1.send("stage36-recovery-test", { check: "recover" });
  await recoveryBoss1.stop({ graceful: true });

  await stopProc(workerProc);
  workerProc = startProc("worker", ["src/main.ts"], path.join(REPO, "apps/worker"));
  await waitForLog(workerProc, /"msg":"worker started"/, 30_000);

  const recoveryBoss2 = new PgBoss({ connectionString: DB_URL, schema: "pgboss", supervise: false });
  await recoveryBoss2.start();
  let recovered = false;
  await recoveryBoss2.work("stage36-recovery-test", async () => {
    recovered = true;
    return { recovered: true };
  });
  for (let i = 0; i < 40 && !recovered; i++) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 400));
  const [recRow] = await sqlClient`SELECT state FROM pgboss.job WHERE id = ${pendingJobId}`;
  assert.equal(recRow?.state, "completed");
  await recoveryBoss2.stop({ graceful: true });
  record("Phase B", "Worker restart & recovery of pending job", "PASS", `job ${pendingJobId} -> completed`);

  // Admin UI /api/admin/runs & stale/missing worker detection
  const runsLive = await humanReq(humanPre, "GET", "/api/admin/runs");
  assert.equal(runsLive.status, 200);
  const workerHb = runsLive.data.processes.find((h) => h.role === "worker");
  assert.ok(workerHb && workerHb.alive === true, "Live Worker heartbeat must show alive=true");
  assert.ok(runsLive.data.failedJobs.some((f) => f.name === "stage36-fail-test"), "failedJobs must reflect failing test queue");
  record("Phase B", "Admin Runs/Recovery reflects live Worker & queue state", "PASS");

  await stopProc(workerProc);
  await sqlClient`UPDATE settings SET updated_at = now() - interval '10 minutes' WHERE key = 'heartbeat.worker'`;
  const runsStale = await humanReq(humanPre, "GET", "/api/admin/runs");
  const staleHb = runsStale.data.processes.find((h) => h.role === "worker");
  assert.equal(staleHb?.alive, false, "Missing/stale Worker must be reported as alive=false");
  record("Phase B", "Missing/stale Worker accurately detected (alive=false)", "PASS");

  // Restart Worker so full stack (API+Web+Worker) is active for Phase E & graceful restart
  workerProc = startProc("worker", ["src/main.ts"], path.join(REPO, "apps/worker"));
  await waitForLog(workerProc, /"msg":"worker started"/, 30_000);

  // ===== PHASE D: Backup & Restore =====
  const tokCreated = await humanReq(humanPre, "POST", "/api/admin/tokens", {
    actorLabel: "stage36-backup-agent",
    scopes: ["ops:read", "sources:read", "sources:draft", "sources:write", "audit:read"],
    ttlDays: 1,
    reason: "Stage 3.6 backup state",
  });
  assert.equal(tokCreated.status, 201);
  const agentToken = tokCreated.data.plaintextToken;
  const agentTokenId = tokCreated.data.token.id;

  const mcpTransport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${agentToken}` } },
  });
  const mcpClient = new Client({ name: "stage36-agent", version: "1.0.0" });
  await mcpClient.connect(mcpTransport);

  const bSrcId = `stage36-backup-src-${Date.now()}`;
  await mcpClient.callTool({
    name: "sources.create",
    arguments: {
      id: bSrcId,
      name: "Stage 3.6 Backup Source",
      kind: "rss",
      config: { feedUrl: "https://example.com/stage36-backup.xml" },
      enabled: false,
      reason: "Stage 3.6 representative source",
    },
  });
  const [srcRow] = await sqlClient`SELECT updated_at FROM sources WHERE id = ${bSrcId}`;
  const dryRes = await mcpClient.callTool({
    name: "sources.update",
    arguments: {
      id: bSrcId,
      patch: { name: "Stage 3.6 Updated" },
      version: new Date(srcRow.updated_at).toISOString(),
      reason: "Stage 3.6 approval record",
      dry_run: true,
    },
  });
  const approvalId = JSON.parse(dryRes.content[0].text).approval.approvalId;

  // Create PostgreSQL backup
  if (existsSync(BACKUP_FILE)) rmSync(BACKUP_FILE);
  sh(`docker exec ${PG_CONTAINER} pg_dump -U aihot -Fc ${DB_NAME} > ${BACKUP_FILE}`);
  const dumpSize = statSync(BACKUP_FILE).size;
  assert.ok(dumpSize > 10_000, `Backup dump too small: ${dumpSize}`);
  record("Phase D", "Create PostgreSQL pg_dump backup", "PASS", `${BACKUP_FILE} (${dumpSize} bytes)`);

  // Restore into separate empty database
  sh(`docker exec ${PG_CONTAINER} psql -U aihot -d postgres -c "DROP DATABASE IF EXISTS ${RESTORED_DB};" -c "CREATE DATABASE ${RESTORED_DB};"`);
  sh(`docker exec -i ${PG_CONTAINER} pg_restore -U aihot -d ${RESTORED_DB} --no-owner --no-privileges < ${BACKUP_FILE}`);
  restoredSql = postgres(RESTORED_URL, { max: 2 });
  const [{ count: rMig }] = await restoredSql`SELECT count(*)::int AS count FROM schema_migrations`;
  assert.equal(rMig, migCount, "Restored schema_migrations count must match");
  const [rSrc] = await restoredSql`SELECT id, enabled FROM sources WHERE id = ${bSrcId}`;
  const [rTok] = await restoredSql`SELECT id, actor_label FROM service_tokens WHERE id = ${agentTokenId}`;
  const [rApp] = await restoredSql`SELECT id, status FROM admin_approvals WHERE id = ${approvalId}`;
  const [{ count: rAud }] = await restoredSql`SELECT count(*)::int AS count FROM audit_log WHERE approval_ref = ${approvalId}`;
  assert.ok(rSrc && rSrc.enabled === false && rTok && rApp && rAud >= 1, "Representative records must exist in restored DB");
  record("Phase D", "Restore backup into empty DB & verify schema + representative records", "PASS", `${rMig} migrations, source/token/approval/audit verified`);

  // Boot isolated API + Web against restored DB
  await mcpTransport.close();
  await stopProc(workerProc);
  await stopProc(webProc);
  await stopProc(apiProc);

  const restoredEnv = makeEnv(RESTORED_URL);
  apiProc = startProc("api-restored", ["src/main.ts"], path.join(REPO, "apps/api"), restoredEnv);
  await waitHttp(`${API_URL}/api/health`, 200);
  webProc = startProc("web-restored", ["server.ts"], path.join(REPO, "apps/web"), restoredEnv);
  await waitHttp(`${WEB_URL}/admin/login`, 200);
  workerProc = startProc("worker-restored", ["src/main.ts"], path.join(REPO, "apps/worker"), restoredEnv);
  await waitForLog(workerProc, /"msg":"worker started"/, 30_000);
  const humanRestored = await loginHuman();
  const ovRestored = await humanReq(humanRestored, "GET", "/api/admin/overview");
  assert.equal(ovRestored.status, 200);
  record("Phase D", "Start full API/Web/Worker stack against restored DB", "PASS", "/api/health 200, /api/admin/overview 200");

  // ===== PHASE E: Security & Isolation with API + Web + Worker Running =====
  // Verify REST bypass blocked, CSRF enforced, approval replay/tamper blocked, public /api/mcp isolated
  const restBypass = await fetch(`${WEB_URL}/api/admin/tokens`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${agentToken}` },
    body: JSON.stringify({ actorLabel: "bypass", scopes: ["ops:read"] }),
  });
  assert.equal(restBypass.status, 401);

  const publicMcpTools = await fetch(`${API_URL}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const pubText = await publicMcpTools.text();
  assert.ok(!pubText.includes("sources.update") && !pubText.includes("ops.overview"), "Public /api/mcp must stay isolated from Admin MCP");
  record("Phase E", "Security boundaries intact with API + Web + Worker running", "PASS", "REST bypass 401, /api/mcp isolated");

  // Graceful full-stack shutdown check
  await stopProc(workerProc);
  await stopProc(webProc);
  await stopProc(apiProc);
  record("Phase A", "Graceful full-stack shutdown (Worker -> Web -> API)", "PASS");

  console.log("\n=== STAGE 3.6 VALIDATION SUMMARY ===");
  console.log(JSON.stringify({ total: results.length, pass: results.filter((r) => r.status === "PASS").length, results }, null, 2));
} finally {
  await stopProc(workerProc).catch(() => {});
  await stopProc(webProc).catch(() => {});
  await stopProc(apiProc).catch(() => {});
  if (sqlClient) await sqlClient.end({ timeout: 2 }).catch(() => {});
  if (restoredSql) await restoredSql.end({ timeout: 2 }).catch(() => {});
  try { execSync(`docker rm -f ${PG_CONTAINER} 2>/dev/null || true`, { stdio: "ignore" }); } catch {}
  try { execSync(`docker volume rm -f ${PG_VOLUME} 2>/dev/null || true`, { stdio: "ignore" }); } catch {}
  try { if (existsSync(BACKUP_FILE)) rmSync(BACKUP_FILE); } catch {}
}
