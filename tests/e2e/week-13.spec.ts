import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第13回（097〜104）を、学生と同じ操作で通しで完了する。PC 幅では R のステップ（099〜102）を実際に動かす。
// 書き換えのクイズは正解のコードで答え合わせをするので、出力はその正解のコードの結果になる。
// 時間が足りないときは 103・104 を省ける（設計書11.1）。097〜102 だけを終えた時点では分析カードは出ず、
// 102 の種明かしで5つの欄がそろう。104 を終えると第13回の分析カードが出て、カードの一覧にも入る。
// 保存した図が1枚もなくても（このテストでは図を保存しない）、どのステップも進められる
test.describe.configure({ timeout: 600_000 });
const FIRST = ['097', '098', '099', '100', '101', '102'];
const LAST = ['103', '104'];
const CARD = '提案は、結論・根拠の図・数字・打ち手・注意点の順に、1枚にまとめる。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

/** 097〜102 だけを終えた状態：5つの欄がそろったと書かれ、第13回のカードはまだない */
async function expectNoCardYet(page: Page) {
  await expect(page.locator('.step-stage-5')).toContainText('これで、提案1枚の5つの欄がそろいました。');
  await page.goto('./#/cards');
  await expect(page.getByText('集めたカード：0 / 14')).toBeVisible();
  await expect(page.getByText('まだ保存した図はありません。')).toBeVisible();
  await expect(page.locator('.rule-card:not(.is-locked)')).toHaveCount(0);
}

async function expectCard(page: Page, narrow: boolean) {
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 13');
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
  '100': ['40000', '2132.25', '1958.959', '173.2908', '0.08846064'],
  '101': ['173.2908', '1039745', '39744.8', '1033365'],
  '102': ['40000 obs. of  6 variables', 'member_id', 'sales_yen'],
};

test('PC 幅：第13回を R で実行して完了し、102 までではカードが出ず、104 でカードが手に入る', async ({ page }) => {
  // webR の本体とパッケージは同梱のものを使い、外へは取りに行かない
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  for (const id of FIRST) {
    await walkStep(page, id, { r: 'run' });
    const out = page.locator('.output');
    for (const v of SHOWN[id] ?? []) await expect(out.locator('.console')).toContainText(v);
    if (id === '099') {
      await expect(out.locator('canvas.plot')).toHaveCount(1);
      await expect(page.getByRole('button', { name: '図を保存' })).toBeVisible();
    }
    if (id === '097' || id === '098') await expect(page.getByText('このステップに操作はありません。')).toBeVisible();
    await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectNoCardYet(page);
  for (const id of LAST) {
    await walkStep(page, id, { r: 'run' });
    if (id !== '104') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, false);
});

test('390px 幅：第13回を横にはみ出さずに完了し、102 までではカードが出ず、104 でカードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of FIRST) {
    await walkStep(page, id);
    await noPageOverflow(page);
    await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectNoCardYet(page);
  await noPageOverflow(page);
  for (const id of LAST) {
    await walkStep(page, id);
    await noPageOverflow(page);
    if (id !== '104') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, true);
});
