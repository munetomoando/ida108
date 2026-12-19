import { test } from '@playwright/test';
import { walkStep } from './walk';

// 共通の手順 walk.ts の R の3通りを、見本の 057（クイズなし）・058（書き換えのクイズ）で確かめる。第8回以降の E2E はこの手順を使う
test.describe.configure({ timeout: 300_000 });

test('R を使わずに先へ進む（skip）で 057・058 を完了できる', async ({ page }) => {
  await walkStep(page, '057');
  await walkStep(page, '058');
});

test('R を実行して（run）057 は実行、058 は solution に書き換えて正解し、完了できる', async ({ page }) => {
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  await walkStep(page, '057', { r: 'run' });
  await walkStep(page, '058', { r: 'run' });
});

test('390px 幅では PC で開く案内を確かめ、確認に答えて完了できる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await walkStep(page, '057');
  await walkStep(page, '058');
});
