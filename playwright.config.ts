import { defineConfig } from '@playwright/test';

// 部品は開発用の見本ページ（#/dev/explore・#/dev/r）で確かめるため、Vite の開発サーバーを使う。
// webR 本体とパッケージ（public/webr・public/webr-repo）は先に vendor-webr.mjs で置く。R の E2E は tests/e2e/r-step.spec.ts の中でタイムアウトを延ばす
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 30_000 },
  workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5179/', trace: 'retain-on-failure' },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'node scripts/vendor-webr.mjs && npx vite --port 5179 --strictPort', url: 'http://localhost:5179/', reuseExistingServer: true },
});
