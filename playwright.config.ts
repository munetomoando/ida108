import { defineConfig } from '@playwright/test';

// 画面の操作の部品は開発用の見本ページ（#/dev/explore）で確かめるため、Vite の開発サーバーを使う
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 30_000 },
  workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5179/', trace: 'retain-on-failure' },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npx vite --port 5179 --strictPort', url: 'http://localhost:5179/', reuseExistingServer: true },
});
