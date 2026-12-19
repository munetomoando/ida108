import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第10回（073〜080）を、学生と同じ操作で通しで完了する。PC 幅では R を実際に動かす（webR の起動が遅いので時間を長めに取る）。
// 書き換えのクイズは正解のコードで答え合わせをするので、出力はその正解のコードの結果になる。
// 390px 幅では「PC で開いてください」の案内のうえで確認に答える。最後の 080 で第10回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 600_000 });
const IDS = ['073', '074', '075', '076', '077', '078', '079', '080'];
const CARD = '広告の効果は、見せた群と見せない群を無作為に分けて比べると、因果として言える。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function expectCard(page: Page, narrow: boolean) {
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 10');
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
  '073': ['20000', '2086', '0.104'],
  '074': ['17914', '2086', '4.35', '2845', '2049', '1959'],
  '075': ['2132.25', '1958.959', '173.2908', '0.08846064'],
  '076': ['2336', '0.491', '0.503'],
  '077': ['0.2079639', '0.3034361', '3.2784', '3.0227'],
  '078': ['2108.', '0.0384', '0.0728', '0.122'],
  '079': ['173.2908', '3465816', '1386326', '-613673.6'],
  '080': [],
};

test('PC 幅：第10回の8ステップを R で実行して完了し、分析カードが手に入る', async ({ page }) => {
  // webR の本体とパッケージは同梱のものを使い、外へは取りに行かない
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  for (const id of IDS) {
    await walkStep(page, id, { r: 'run' });
    const out = page.locator('.output');
    for (const v of SHOWN[id]) await expect(out.locator('.console')).toContainText(v);
    if (id === '080') {
      await expect(out.locator('canvas.plot')).toHaveCount(1);
      await expect(page.getByRole('button', { name: '図を保存' })).toBeVisible();
    }
    if (id !== '080') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, false);
});

test('390px 幅：第10回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of IDS) {
    await walkStep(page, id);
    await noPageOverflow(page);
    if (id !== '080') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, true);
});
