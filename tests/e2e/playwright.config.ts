import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "../../test-results/e2e-report", open: "never" }]],
  outputDir: "../../test-results/e2e",
  use: {
    baseURL: "http://127.0.0.1:4141",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "npm.cmd run e2e:server -w @twiggy/api",
    url: "http://127.0.0.1:4141",
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
