import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第7回（049〜056）を、学生と同じ操作で通しで完了する。最後の 056 で第7回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 300_000 });
const IDS = ['049', '050', '051', '052', '053', '054', '055', '056'];
const CARD = '人件費は、勤務の時間と時給に、深夜の割増と最低賃金の改定まで入れて見積もる。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function walkWeek(page: Page, narrow: boolean) {
  for (const id of IDS) {
    await walkStep(page, id);
    if (narrow) await noPageOverflow(page);
    if (id !== '056') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  // 056 を完了すると、その場に第7回の分析カードが出る
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 7');
  await expect(card).toContainText(CARD);
  await card.getByRole('link', { name: '集めたカードを見る →' }).click();
  await expect(page).toHaveURL(/#\/cards$/);
  await expect(page.getByText('集めたカード：1 / 14')).toBeVisible();
  await expect(page.locator('.rule-card:not(.is-locked)')).toContainText(CARD);
  if (narrow) await noPageOverflow(page);
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /進捗 8\/108/ })).toBeVisible();
}

test('PC 幅：第7回の8ステップを通しで完了し、分析カードが手に入る', async ({ page }) => {
  await walkWeek(page, false);
});

test('390px 幅：第7回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await walkWeek(page, true);
});
