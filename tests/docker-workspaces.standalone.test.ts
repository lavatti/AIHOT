import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");

describe("Docker workspace & package-lock.json parity", () => {
  const modulesDir = path.join(ROOT, "modules");
  const moduleNames = readdirSync(modulesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(modulesDir, d.name, "package.json")))
    .map((d) => d.name)
    .sort();

  it("copies every module package.json in Dockerfile before RUN npm ci", () => {
    const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
    const npmCiIdx = dockerfile.indexOf("RUN npm ci");
    assert.ok(npmCiIdx > 0, "Dockerfile must contain RUN npm ci");
    const beforeNpmCi = dockerfile.slice(0, npmCiIdx);

    const missing = moduleNames.filter(
      (name) => !beforeNpmCi.includes(`COPY modules/${name}/package.json modules/${name}/`),
    );
    assert.deepEqual(
      missing,
      [],
      `Add COPY modules/<name>/package.json modules/<name>/ before RUN npm ci for: ${missing.join(", ")}`,
    );
  });

  it("registers every module workspace in package-lock.json so npm ci succeeds", () => {
    const lock = JSON.parse(readFileSync(path.join(ROOT, "package-lock.json"), "utf8")) as {
      packages?: Record<string, unknown>;
    };
    const packages = lock.packages ?? {};
    const missing = moduleNames.filter((name) => !(`modules/${name}` in packages));
    assert.deepEqual(
      missing,
      [],
      `Run 'npm install --package-lock-only' to register missing workspaces in package-lock.json: ${missing.join(", ")}`,
    );
  });
});
