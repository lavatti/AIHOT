import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const RESULTS_DIR = path.join(ROOT, "allure-results");
const withE2e = process.argv.includes("--with-e2e");

const SUITES = [
  {
    name: "TypeScript typecheck (all workspaces)",
    fullName: "gate.static.typecheck",
    epic: "Static & Architecture",
    feature: "TypeScript",
    story: "typecheck",
    cmd: "npm",
    args: ["run", "typecheck"],
    cwd: ROOT,
  },
  {
    name: "Localization & i18n checks (test:i18n)",
    fullName: "gate.i18n.checks",
    epic: "Localization & Branding",
    feature: "i18n",
    story: "test:i18n",
    cmd: "npm",
    args: ["run", "test:i18n"],
    cwd: ROOT,
  },
  {
    name: "Standalone unit & contract tests (test:standalone)",
    fullName: "gate.unit.standalone",
    epic: "Unit & Contract",
    feature: "Standalone",
    story: "test:standalone",
    cmd: "npm",
    args: ["run", "test:standalone"],
    cwd: ROOT,
  },
  {
    name: "Architecture invariants (env, fonts, web text, static imports)",
    fullName: "gate.static.architecture",
    epic: "Static & Architecture",
    feature: "Architecture",
    story: "architecture.test.ts",
    cmd: "node",
    args: [
      "--test",
      "--test-name-pattern=every environment variable|web font sizes|reader-facing web text|static imports",
      "tests/architecture.test.ts",
    ],
    cwd: ROOT,
  },
  {
    name: "Portainer environment parity check (verify:portainer)",
    fullName: "gate.deployment.portainer",
    epic: "Deployment & Parity",
    feature: "Portainer",
    story: "verify:portainer",
    cmd: "npm",
    args: ["run", "verify:portainer"],
    cwd: ROOT,
  },
];

if (withE2e) {
  SUITES.push({
    name: "Web build + Playwright responsive/i18n/branding E2E",
    fullName: "gate.e2e.playwright",
    epic: "E2E & Visual",
    feature: "Playwright",
    story: "responsive-i18n-branding",
    cmd: "bash",
    args: ["-c", "npm run build -w @aihot/web && cd apps/web && npx playwright test tests/e2e/responsive-i18n-branding.spec.ts"],
    cwd: ROOT,
  });
}

rmSync(RESULTS_DIR, { recursive: true, force: true });
mkdirSync(RESULTS_DIR, { recursive: true });

let anySuiteFailed = false;

for (const suite of SUITES) {
  console.log(`\n=== [Allure Gate] Running: ${suite.name} ===`);
  const start = Date.now();
  const res = spawnSync(suite.cmd, suite.args, {
    cwd: suite.cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stop = Date.now();
  const stdout = res.stdout ?? "";
  const stderr = res.stderr ?? "";
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);

  const passed = res.status === 0;
  if (!passed) anySuiteFailed = true;

  const uuid = randomUUID();
  const historyId = createHash("md5").update(suite.fullName).digest("hex");
  const result = {
    uuid,
    historyId,
    name: suite.name,
    fullName: suite.fullName,
    status: passed ? "passed" : "failed",
    stage: "finished",
    start,
    stop,
    labels: [
      { name: "epic", value: suite.epic },
      { name: "feature", value: suite.feature },
      { name: "story", value: suite.story },
      { name: "suite", value: suite.feature },
    ],
    ...(passed
      ? {}
      : {
          statusDetails: {
            message: `Exited with status ${res.status ?? "null"}`,
            trace: [stderr, stdout].filter(Boolean).join("\n").slice(-8000),
          },
        }),
  };

  writeFileSync(path.join(RESULTS_DIR, `${uuid}-result.json`), JSON.stringify(result, null, 2));
}

console.log("\n=== [Allure Gate] Generating Allure 3 report ===");
const gen = spawnSync(
  "npx",
  ["allure", "generate", "allure-results", "--config", "allurerc.mjs", "--output", "allure-report", "--clean"],
  { cwd: ROOT, stdio: "inherit" },
);

console.log("\n=== [Allure Gate] Running Allure 3 quality gate ===");
const gate = spawnSync(
  "npx",
  ["allure", "quality-gate", "allure-results", "--config", "allurerc.mjs", "--max-failures", "0"],
  { cwd: ROOT, stdio: "inherit" },
);

if (anySuiteFailed || gen.status !== 0 || gate.status !== 0) {
  process.exit(1);
}
