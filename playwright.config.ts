import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4174/veil/";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.e2e.ts",
  use: { baseURL, browserName: "chromium" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1360, height: 850 } } },
    {
      name: "phone",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    // Keep the isolated test port available alongside a local review preview.
    command: "npm run preview -- --port 4174 --strictPort --bypass-lock",
    url: baseURL,
    reuseExistingServer: false,
  },
});
