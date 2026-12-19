import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第9回（065〜072）を、学生と同じ操作で通しで完了する。PC 幅では R を実際に動かす（webR の起動が遅いので時間を長めに取る）。
// 書き換えのクイズは正解のコードで答え合わせをするので、出力はその正解のコードの結果になる。
// 390px 幅では「PC で開いてください」の案内のうえで確認に答える。最後の 072 で第9回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 600_000 });
const IDS = ['065', '066', '067', '068', '069', '070', '071', '072'];
const CARD = '遅れや欠品の原因は、会社ごとだけでなく便（時間帯）ごとにも分けて集計すると、見当がつく。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function expectCard(page: Page, narrow: boolean) {
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 9');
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
  '065': ['21900', '5.032', '322'],
  '066': ['998', '0.04557078'],
  '067': ['10.5', '0.245'],
  '068': ['18.6', '0.581', '2.56'],
  '069': ['6570', '3650', '0.556', '0.238'],
  '070': ['0.39630474', '0.05005423'],
  '071': ['325', '0.217', '0.564', '0.238', '0.72'],
  '072': ['2.35', '0.263', '0.490'],
};

test('PC 幅：第9回の8ステップを R で実行して完了し、分析カードが手に入る', async ({ page }) => {
  // webR の本体とパッケージは同梱のものを使い、外へは取りに行かない
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  for (const id of IDS) {
    await walkStep(page, id, { r: 'run' });
    const out = page.locator('.output');
    for (const v of SHOWN[id]) await expect(out.locator('.console')).toContainText(v);
    if (id === '070') {
      await expect(out.locator('canvas.plot')).toHaveCount(1);
      await expect(page.getByRole('button', { name: '図を保存' })).toBeVisible();
    }
    if (id !== '072') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, false);
});

test('390px 幅：第9回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of IDS) {
    await walkStep(page, id);
    await noPageOverflow(page);
    if (id !== '072') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, true);
});
