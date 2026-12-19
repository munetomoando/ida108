import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第12回（089〜096）を、学生と同じ操作で通しで完了する。PC 幅では R を実際に動かす（webR の起動が遅いので時間を長めに取る）。
// 書き換えのクイズは正解のコードで答え合わせをするので、出力はその正解のコードの結果になる。
// 390px 幅では「PC で開いてください」の案内のうえで確認に答える。最後の 096 で第12回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 600_000 });
const IDS = ['089', '090', '091', '092', '093', '094', '095', '096'];
const CARD = '出店先は、既存店の実績から分かった立地の種類ごとの売上の見込みを軸にし、人口は補助の条件として比べて選ぶ。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function expectCard(page: Page, narrow: boolean) {
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 12');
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
  '089': ['525466.', '406225.', '370092.', '362646.'],
  '090': ['1070.', '654.', '566.', '502.'],
  '091': ['928666', '750559', '69139', '107346'],
  '092': ['-0.4247401'],
  '093': ['150525.', '390528.', '621183.'],
  '094': ['444579.', '663175.', '297744.', '427408.'],
  '095': ['94.94177', '86.92597', '71.29057'],
  '096': ['55.98451', '54.42097', '39.29532'],
};

test('PC 幅：第12回の8ステップを R で実行して完了し、分析カードが手に入る', async ({ page }) => {
  // webR の本体とパッケージは同梱のものを使い、外へは取りに行かない
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  for (const id of IDS) {
    await walkStep(page, id, { r: 'run' });
    const out = page.locator('.output');
    for (const v of SHOWN[id]) await expect(out.locator('.console')).toContainText(v);
    if (id === '092' || id === '093' || id === '096') await expect(out.locator('canvas.plot')).toHaveCount(1);
    if (id === '093' || id === '096') await expect(page.getByRole('button', { name: '図を保存' })).toBeVisible();
    if (id === '092') await expect(page.getByRole('button', { name: '図を保存' })).toHaveCount(0);
    if (id !== '096') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, false);
});

test('390px 幅：第12回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const id of IDS) {
    await walkStep(page, id);
    await noPageOverflow(page);
    if (id !== '096') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  await expectCard(page, true);
});
