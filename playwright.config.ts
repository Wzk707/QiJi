import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const baseURL = `http://127.0.0.1:${port}`;
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    channel,
  },
  projects: [
    {
      name: "edge-desktop",
      use: { ...devices["Desktop Edge"], channel },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${port} --hostname 127.0.0.1`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      CAMPUS_DEMO_MODE: "true",
      CAMPUS_ADMIN_TOKEN: "",
      CAMPUS_RESET_TOKEN: "",
      CAMPUS_STORAGE_ENGINE: "sqlite",
      CAMPUS_SQLITE_FILE: "data/test-e2e.sqlite",
      CAMPUS_DATA_FILE: "data/test-e2e.json",
      ZHIPU_API_KEY: "",
      DASHSCOPE_API_KEY: "",
    },
  },
});
