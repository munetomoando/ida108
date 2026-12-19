import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第2回（009〜016）を、学生と同じ操作で通しで完了する。最後の 016 で第2回の分析カードが出て、カードの一覧にも入る
test.describe.configure({ timeout: 300_000 });
const IDS = ['009', '010', '011', '012', '013', '014', '015', '016'];
const CARD = '明日の数字を見通すには、過去の売れ方と、その日の条件（気温や曜日）の関係を確かめる。';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function walkWeek(page: Page, narrow: boolean) {
  for (const id of IDS) {
    await walkStep(page, id);
    if (narrow) await noPageOverflow(page);
    if (id !== '016') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  // 016 を完了すると、その場に第2回の分析カードが出る
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 2');
  await expect(card).toContainText(CARD);
  await card.getByRole('link', { name: '集めたカードを見る →' }).click();
  await expect(page).toHaveURL(/#\/cards$/);
  await expect(page.getByText('集めたカード：1 / 14')).toBeVisible();
  await expect(page.locator('.rule-card:not(.is-locked)')).toContainText(CARD);
  if (narrow) await noPageOverflow(page);
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /進捗 8\/108/ })).toBeVisible();
}

test('PC 幅：第2回の8ステップを通しで完了し、分析カードが手に入る', async ({ page }) => {
  await walkWeek(page, false);
});

test('390px 幅：第2回の8ステップを横にはみ出さずに完了し、分析カードが手に入る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await walkWeek(page, true);
});
