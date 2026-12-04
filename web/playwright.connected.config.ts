import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./acceptance",
  timeout: 180_000,
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: process.env.SELLEROS_TEST_WEB_URL ?? "http://localhost:5173",
    trace: "off",
    screenshot: "off",
    ...devices["Desktop Chrome"],
  },
});
