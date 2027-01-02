import { defineConfig } from '@playwright/test';
import { loadEnv } from 'vite';

const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
export const api = new URL(env.VITE_SUPABASE_URL || 'http://invalid');
const server = new URL(env.SUPABASE_URL || api.href);
const local = (url:URL)=>['127.0.0.1','localhost'].includes(url.hostname) && url.protocol==='http:' &&
  !url.username && !url.password && url.pathname==='/' && !url.search && !url.hash;
if (!local(api) || !local(server) || api.port!==server.port) throw new Error('Both test Supabase URLs must point to the same local stack.');

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/*.stress.spec.ts',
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
