import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const cwd = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let browser;
try {
  browser = require.resolve("@playwright/test/cli");
} catch {
  try {
    browser = require.resolve("playwright/cli");
  } catch {
    console.error(
      "Install existing testing package dependencies (npm ci) first.",
    );
  }
}
const unit = spawnSync(process.execPath, ["run-unit.mjs"], {
  cwd,
  stdio: "inherit",
});
// Always execute browser tests, even if a regression test failed.
const e2e = browser
  ? spawnSync(
      process.execPath,
      [browser, "test", "--config", "playwright.extension.config.mjs"],
      { cwd, stdio: "inherit" },
    )
  : { status: 1 };
console.log(`Unit exit code: ${unit.status}; Browser exit code: ${e2e.status}`);
process.exitCode = unit.status === 0 && e2e.status === 0 ? 0 : 1;
