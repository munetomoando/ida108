import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 第14回（105〜108）を、学生と同じ操作で通しで完了する。4ステップとも操作はなく（work は none）、
// グループでの作業は「提案1枚」の画面で行う。105・106 からその画面へ行ける。108 を終えると第14回の分析カードが出て、
// 種明かしで続きを学ぶ先として da108 を案内する。ほかの107ステップを終えた状態で 108 を終えると、全体が 108 / 108 になる
test.describe.configure({ timeout: 300_000 });
const IDS = ['105', '106', '107', '108'];
const CARD = '分析の価値は、相手が判断できる形で伝えて初めて生まれる。';
const DA108 = 'https://munetomoando.github.io/da108/';

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function walkWeek(page: Page, narrow: boolean) {
  for (const id of IDS) {
    await walkStep(page, id);
    await expect(page.getByText('このステップに操作はありません。')).toBeVisible();
    if (narrow) await noPageOverflow(page);
    if (id !== '108') await expect(page.locator('.rule-card')).toHaveCount(0);
  }
  // 108：分析カード 14 と、da108 への案内。最後のステップなので「次のステップへ進む」はなく、下は「目次へ」
  const card = page.locator('.rule-card');
  await expect(card).toContainText('分析カード 14');
  await expect(card).toContainText(CARD);
  await expect(page.getByRole('link', { name: 'Rデータ分析 108ステップ（da108）' })).toHaveAttribute('href', DA108);
  await expect(page.getByText('これで、108ステップはすべて終わりです。')).toBeVisible();
  await expect(page.getByRole('link', { name: /次のステップへ進む/ })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: '前後のステップ' }).getByRole('link', { name: '目次へ' })).toBeVisible();
  await card.getByRole('link', { name: '集めたカードを見る →' }).click();
  await expect(page).toHaveURL(/#\/cards$/);
  await expect(page.getByText('集めたカード：1 / 14')).toBeVisible();
  await expect(page.locator('.rule-card:not(.is-locked)')).toContainText(CARD);
  if (narrow) await noPageOverflow(page);
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /進捗 4\/108/ })).toBeVisible();
}

test('PC 幅：第14回を完了すると、108 で分析カード 14 と da108 の案内が出る', async ({ page }) => {
  await walkWeek(page, false);
});

test('390px 幅：第14回を横にはみ出さずに完了する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await walkWeek(page, true);
});

test('105・106 の本文から「提案1枚」の画面へ行ける', async ({ page }) => {
  for (const id of ['105', '106']) {
    await walkStep(page, id);
    await page.locator('.step-stage-5').getByRole('link', { name: '「提案1枚」の画面' }).first().click();
    await expect(page).toHaveURL(/#\/proposal$/);
    await expect(page.getByRole('heading', { level: 1, name: '提案1枚' })).toBeVisible();
    await expect(page.getByRole('button', { name: '持ち寄りファイルを読み込む' })).toBeVisible();
  }
});

test('ほかの107ステップを終えた状態で 108 を終えると、全体が 108 / 108 になり、カードは 14 枚そろう', async ({ page }) => {
  await page.goto('./#/');
  await page.evaluate(() => {
    const steps: Record<string, unknown> = {};
    for (let i = 1; i <= 107; i++) steps[String(i).padStart(3, '0')] = { done: true, answers: {}, checks: {} };
    localStorage.setItem('ida108.v1', JSON.stringify({ version: 1, steps }));
  });
  await page.reload();
  await expect(page.getByRole('link', { name: '続きから（ステップ108）' })).toBeVisible();
  await walkStep(page, '108');
  await expect(page.locator('.step-overall')).toContainText('108 / 108');
  await page.goto('./#/');
  await expect(page.locator('.hero .overall')).toContainText('完了 108 / 108');
  // すべて終えると、「続きから」のボタンは出ない
  await expect(page.getByRole('link', { name: /続きから|ステップ1から始める/ })).toHaveCount(0);
  await page.goto('./#/cards');
  await expect(page.getByText('集めたカード：14 / 14')).toBeVisible();
  await expect(page.locator('.rule-card.is-locked')).toHaveCount(0);
  await page.goto('./#/progress');
  await expect(page.locator('.lead')).toContainText('完了 108 / 108 ステップ');
});
