import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第11回（081〜088）を、学生と同じ操作で通しで完了する。PC 幅では R を実際に動かす（webR の起動が遅いので時間を長めに取る）。
// 書き換えのクイズは正解のコードで答え合わせをするので、出力はその正解のコードの結果になる。
// 390px 幅では「PC で開いてください」の案内のうえで確認に答える。最後の 088 で第11回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 600_000 });
const IDS = ['081', '082', '083', '084', '085', '086', '087', '088'];
const CARD = '出店の影響は、出店された店と、されなかった店の変化の差で測る。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function expectCard(page: Page, narrow: boolean) {
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 11');
  await expect(card).toContainText(CARD);
  await card.getByRole('link', { name: '集めたカードを見る →' }).click();
  await expect(page).toHaveURL(/#\/cards$/);
  await expect(page.getByText('集めたカード：1 / 14')).toBeVisible();
  await expect(page.locator('.rule-card:not(.is-locked)')).toContainText(CARD);
  if (narrow) await noPageOverflow(page);
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /進捗 8\/108/ })).toBeVisible();
}

// 本文に書いた値が、webR の出力にも出ること（書き換えのクイズは正解のコードの出力）
const SHOWN: Record<string, string[]> = {
  '081': ['住宅地', '郊外', '駅前', '150', '360'],
  '082': ['180', '661.6333', '613.7222', '-0.07241339'],
  '083': ['16', '836.4465', '854.3368', '0.02138843'],
  '084': ['662.', '615.', '-0.0708', '0.0214', '-0.0922'],
  '085': [],
  '086': ['910.', '890.', '-0.0218', '0.0664', '-0.0883'],
  '087': ['121050890', '171983810', '51794451'],
  '088': [],
};

test('PC 幅：第11回の8ステップを R で実行して完了し、分析カードが手に入る', async ({ page }) => {
  // webR の本体とパッケージは同梱のものを使い、外へは取りに行かない
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  for (const id of IDS) {
    await walkStep(page, id, { r: 'run' });
    const out = page.locator('.output');
    for (const v of SHOWN[id]) await expect(out.locator('.console')).toContainText(v);
    if (id === '085' || id === '088') {
      await expect(out.locator('canvas.plot')).toHaveCount(1);
      await expect(page.getByRole('button', { name: '図を保存' })).toBeVisible();
    }
    if (id !== '088') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, false);
});

test('390px 幅：第11回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of IDS) {
    await walkStep(page, id);
    await noPageOverflow(page);
    if (id !== '088') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, true);
});
