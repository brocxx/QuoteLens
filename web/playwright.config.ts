import { defineConfig, devices } from "@playwright/test";

// Happy-path smoke test. By default it uses the mock API layer, so it needs no backend.
// E2E_REAL_API=1 runs the same flow against the merged FastAPI server on :8000 (start it first:
// `uvicorn server.main:app --port 8000` from the repo root).
const realApi = process.env.E2E_REAL_API === "1";
// E2E_PORT lets tests run while you have the app open on 5173 (mock runs only: the backend's CORS
// allows 5173, so real-API runs must use it). Vite refuses a second dev server for the same project,
// so that mode serves a separate production build with `vite preview` instead.
const port = process.env.E2E_PORT ?? "5173";
const devServer = `npx vite --port ${port} --strictPort`;
const previewServer =
  `npx vite build --outDir .e2e-dist --emptyOutDir && ` +
  `npx vite preview --outDir .e2e-dist --port ${port} --strictPort`;

export default defineConfig({
  testDir: "./e2e",
  timeout: realApi ? 240_000 : 60_000,
  expect: { timeout: realApi ? 90_000 : 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`,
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
    command: process.env.E2E_PORT ? previewServer : devServer,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    env: realApi
      ? {
          VITE_USE_MOCKS: "false",
          VITE_API_BASE: process.env.E2E_API_BASE ?? "http://localhost:8000",
        }
      : { VITE_USE_MOCKS: "true" },
    timeout: 120_000,
  },
});
