import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests of the trainer workflow (npm run test:e2e).
 *
 * The tests start their own dev server on a separate port with a FRESH demo store in
 * .e2e-data (fictional data only, deleted at every run) and with sign-in required, so the
 * real login form is exercised. Real databases are never touched.
 * Uses the installed Google Chrome by default; set PW_CHANNEL="" to use Playwright's Chromium.
 */
const PORT = 3210;
const channel = process.env.PW_CHANNEL ?? "chrome";
const auth = "e2e/.auth/coach.json";

export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    ...(channel ? { channel } : {}),
    acceptDownloads: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/, use: { viewport: { width: 1280, height: 800 } } },
    { name: "desktop", dependencies: ["setup"], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 1440, height: 900 }, storageState: auth } },
    { name: "tablet", dependencies: ["setup"], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, storageState: auth } },
    { name: "phone", dependencies: ["setup"], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: auth } },
  ],
  webServer: {
    // E2E_SERVER=prod tests the production build (run `npm run build` first); default: dev server.
    command: `node -e "require('fs').rmSync('.e2e-data',{recursive:true,force:true})" && npx next ${process.env.E2E_SERVER === "prod" ? "start" : "dev"} -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: { DEMO_DATA_DIR: ".e2e-data", REQUIRE_LOGIN: "true", NEXT_TELEMETRY_DISABLED: "1" },
  },
});
