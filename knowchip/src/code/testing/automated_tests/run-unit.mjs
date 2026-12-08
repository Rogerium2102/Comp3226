import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(dir, "reports"), { recursive: true });
const files = readdirSync(join(dir, "unit"))
  .filter((f) => f.endsWith(".test.mjs"))
  .map((f) => join(dir, "unit", f));
const pattern = process.argv.includes("--regressions-only")
  ? ["--test-name-pattern=REG-"]
  : process.argv.includes("--baseline")
    ? ["--test-skip-pattern=REG-"]
    : [];
const r = spawnSync(
  process.execPath,
  [
    "--test",
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    "--test-reporter=junit",
    `--test-reporter-destination=${join(dir, "reports", "unit-results.xml")}`,
    ...pattern,
    ...files,
  ],
  { cwd: dir, stdio: "inherit" },
);
if (r.error) console.error(r.error);
process.exitCode = r.status ?? 1;
