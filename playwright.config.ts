import { defineConfig } from '@playwright/test';
import { loadEnv } from 'vite';

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
const api = new URL(env.VITE_SUPABASE_URL || 'http://invalid');
if (!['127.0.0.1', 'localhost'].includes(api.hostname) || api.protocol !== 'http:') {
  throw new Error('Buy journey tests require a local Supabase URL. Hosted databases are not allowed.');
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    channel: process.env.E2E_BROWSER_CHANNEL || 'chrome',
    viewport: { width: 1440, height: 1100 },
    actionTimeout: 20_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
