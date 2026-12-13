import { defineConfig, devices } from "@playwright/test";

// Happy-path smoke test. By default it uses the mock API layer, so it needs no backend.
// E2E_REAL_API=1 runs the same flow against the merged FastAPI server on :8000 (start it first:
// `uvicorn server.main:app --port 8000` from the repo root).
const realApi = process.env.E2E_REAL_API === "1";

export default defineConfig({
  testDir: "./e2e",
  timeout: realApi ? 240_000 : 60_000,
  expect: { timeout: realApi ? 90_000 : 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile-390",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: "npx vite --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: false,
    env: realApi
      ? { VITE_USE_MOCKS: "false", VITE_API_BASE: "http://localhost:8000" }
      : { VITE_USE_MOCKS: "true" },
    timeout: 60_000,
  },
});
