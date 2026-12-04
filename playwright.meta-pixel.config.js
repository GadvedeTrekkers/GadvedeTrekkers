import { defineConfig, devices } from "@playwright/test";

/**
 * Pixel verification against `vite preview` (production build with VITE_META_PIXEL_ID set).
 * Started by scripts/verify-meta-pixel.sh — do not use the default playwright.config.js
 * webServer (`npm run dev`), which would not bake in the ID the same way as Render.
 */
export default defineConfig({
  testDir: "./tests",
  testMatch: "meta-pixel.spec.js",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 120000,
  use: {
    baseURL: process.env.META_PIXEL_BASE_URL || "http://127.0.0.1:4177",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
