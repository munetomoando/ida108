import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { stage, walkStep } from './walk';

// 第8回（057〜064）を、学生と同じ操作で通しで完了する。PC 幅では R を実際に動かす（webR の起動が遅いので時間を長めに取る）。
// 390px 幅では「PC で開いてください」の案内のうえで確認に答える。最後の 064 で第8回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 600_000 });
const IDS = ['057', '058', '059', '060', '061', '062', '063', '064'];
const CARD = '画面でやった絞り込み・集計・並べ替えは、R のコードでも同じ結果になり、あとから再現できる。';
const SLOW = { timeout: 180_000 };

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function expectCard(page: Page, narrow: boolean) {
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 8');
  await expect(card).toContainText(CARD);
  await card.getByRole('link', { name: '集めたカードを見る →' }).click();
  await expect(page).toHaveURL(/#\/cards$/);
  await expect(page.getByText('集めたカード：1 / 14')).toBeVisible();
  await expect(page.locator('.rule-card:not(.is-locked)')).toContainText(CARD);
  if (narrow) await noPageOverflow(page);
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /進捗 8\/108/ })).toBeVisible();
}

test('PC 幅：第8回の8ステップを R で実行して完了し、分析カードが手に入る', async ({ page }) => {
  // webR の本体とパッケージは同梱のものを使い、外へは取りに行かない
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  for (const id of IDS) {
    await walkStep(page, id, { r: 'run' });
    const out = page.locator('.output');
    if (id === '059') {
      // R の表は7桁で表示するので、night_total は 4440152 と出る（本文の説明どおり）
      await expect(out.locator('.console')).toContainText('86842320');
      await expect(out.locator('.console')).toContainText('4440152');
      await expect(out.locator('.console')).not.toContainText('4440152.5');
    }
    if (id === '060') await expect(out.locator('.console')).toContainText('6514980');
    if (id === '061' || id === '062') await expect(out.locator('canvas.plot')).toHaveCount(1);
    if (id === '062') await expect(page.getByRole('button', { name: '図を保存' })).toBeVisible();
    if (id === '063') await expect(out.locator('.console')).toContainText('29057340');
    if (id === '064') await expect(out.locator('.console')).toContainText('29057340');
    if (id !== '064') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, false);
});

test('PC 幅：063 は最初のコードのまま実行すると止まり、日本語の説明と原文が出る', async ({ page }) => {
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  await page.goto('./#/step/063');
  const box = stage(page, 2).locator('.exercise').first();
  await box.locator('.choice-item input').first().check();
  await box.getByRole('button', { name: '予想を決める' }).click();
  await page.getByRole('button', { name: '実行', exact: true }).click();
  const err = page.locator('.rstep .feedback-error');
  await expect(err).toContainText('night_hour が見つかりません', SLOW);
  await expect(err.locator('.raw-error')).toContainText('In argument');
  await expect(err.locator('.raw-error')).toContainText("object 'night_hour' not found");
  await expect(stage(page, 4)).toHaveCount(0);
});

test('390px 幅：第8回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of IDS) {
    await walkStep(page, id);
    await noPageOverflow(page);
    if (id !== '064') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, true);
});
