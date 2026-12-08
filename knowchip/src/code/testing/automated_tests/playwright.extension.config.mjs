import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30000,
  expect: { timeout: 8000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "reports/browser-html", open: "never" }],
    ["json", { outputFile: "reports/browser-results.json" }],
  ],
  outputDir: "reports/browser-artifacts",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    headless: process.env.KNOWCHIP_HEADED !== "1",
  },
  webServer: {
    command: "node browser/fixture-server.mjs",
    url: "http://127.0.0.1:18765/health",
    reuseExistingServer: false,
    timeout: 15000,
  },
});
