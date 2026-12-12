import { defineConfig } from '@playwright/test';

// Browser smoke tests for the real game loop: input, rendering, solo rules and a shared space.
// `bun test` covers rules and the Durable Object; this covers what only a browser can show.
const PORT = Number(process.env.DECKO_E2E_PORT ?? 8799);

export default defineConfig({
  testDir: './tests/e2e',
  // `.e2e.ts` keeps these out of `bun test`, which also matches *.spec.ts / *.test.ts.
  testMatch: '**/*.e2e.ts',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--mute-audio'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `bun scripts/dev.ts --port ${PORT}${process.env.DECKO_TEST_ACCOUNT_KEY ? ' --account-fixture' : ''}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 90_000,
    env: {
      DECKO_KEEP_LEGACY_CLIENT: '1', // Legacy-browser regression fixtures; offline and shared A are tested independently.
      DECKO_DO_LOCAL_DIR: `.wrangler/village-e2e-${PORT}`,
      DECKO_INSPECTOR_PORT: String(PORT + 1000),
    },
  },
});
