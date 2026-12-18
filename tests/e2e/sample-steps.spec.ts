import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// 見本の4ステップ（001・002・057・058）を、本番と同じステップ画面で最初から最後まで通す。PC 幅と 390px 幅
test.describe.configure({ timeout: 300_000 });
const SLOW = { timeout: 180_000 };
const FICTION = 'Open24H と取引先・競合は架空の会社で、売上などの社内のデータは教材用に作ったものです。';

const stage = (page: Page, no: number) => page.locator(`.step-stage-${no}`);

async function predictChoice(page: Page, label: string) {
  const box = stage(page, 2).locator('.exercise:not(.is-answered)').first();
  await box.getByLabel(label, { exact: true }).check();
  await box.getByRole('button', { name: '予想を決める' }).click();
}

async function answer(q: Locator, label: string) {
  await q.getByLabel(label, { exact: true }).check();
  await q.getByRole('button', { name: '答え合わせ' }).click();
  await expect(q.getByText('正解です。')).toBeVisible();
}

async function answerChecks(page: Page, labels: string[]) {
  const qs = stage(page, 6).locator('.exercise');
  for (let i = 0; i < labels.length; i++) await answer(qs.nth(i), labels[i]);
  await expect(page.getByText('このステップは完了です。')).toBeVisible();
}

async function noPageOverflow(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
}

async function setCode(page: Page, code: string) {
  const editor = page.locator('.editor .cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

async function step001(page: Page) {
  await page.goto('./#/step/001');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('担当店の昨日の売上を表で見る');
  await expect(page.getByText(FICTION)).toBeVisible();
  await predictChoice(page, '弁当');
  await expect(page.getByTestId('row-count')).toContainText('全 8 行');
  await page.getByLabel('並べ替える列 1').selectOption('sales_yen');
  await page.getByLabel('並べ替えの向き 1').selectOption('desc');
  await expect(page.getByText('できました。')).toBeVisible();
  await expect(stage(page, 4)).toContainText('売上がいちばん大きかった分類は 弁当 で、81,652円');
  await expect(stage(page, 5)).toContainText('並べ替え');
  await answerChecks(page, ['customers', 'sales_yen を基準にして、小さい順にする']);
}

async function step002(page: Page) {
  await page.goto('./#/step/002');
  await expect(page.getByText(FICTION)).toBeVisible();
  await predictChoice(page, '弁当');
  await page.getByLabel('予想する数').fill('1500000');
  await page.getByRole('button', { name: '予想を決める' }).click();
  await expect(page.getByTestId('row-count')).toContainText('全 1 行');
  await page.locator('[data-stage="group"]').getByRole('button', { name: '列を足す' }).click();
  await page.getByLabel('グループ分けの列 1').selectOption('category');
  await expect(page.getByText('できました。')).toBeVisible();
  await expect(page.getByTestId('row-count')).toContainText('全 8 行');
  await expect(stage(page, 4)).toContainText('1,587,729 円');
  await expect(stage(page, 4)).toContainText('1,500,000円');
  await expect(stage(page, 5)).toContainText('グループ別集計');
  await answerChecks(page, ['store_id', '平均']);
  // 第1回の最後のステップは 008 になったので、002 では分析カードは出ない
  await expect(page.locator('.rule-card')).toHaveCount(0);
}

test('PC 幅：第1回の 001・002 を最後まで進める', async ({ page }) => {
  await step001(page);
  await page.getByRole('link', { name: '次のステップへ進む →' }).click();
  await expect(page).toHaveURL(/#\/step\/002$/);
  await step002(page);
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /進捗 2\/108/ })).toBeVisible();
});

test('PC 幅：第8回の 057 を実行すると第1回と同じ表が出て、058 は1か所の書き換えで正解になる', async ({ page }) => {
  await page.route('**/*.r-wasm.org/**', (route) => route.abort());
  await page.goto('./#/step/057');
  await expect(page.getByText(FICTION)).toBeVisible();
  await predictChoice(page, '画面とまったく同じ表になる');
  const code = await page.locator('.editor .cm-content').innerText();
  expect(code).toContain('group_by(category)');
  await page.getByRole('button', { name: '実行', exact: true }).click();
  const out = page.locator('.output .console');
  await expect(out).toContainText('1587729', SLOW);
  await expect(out).toContainText('弁当');
  await expect(stage(page, 4)).toContainText('1,587,729');
  await expect(stage(page, 5)).toContainText('再現性');
  await answerChecks(page, ['filter(date == "2025-12-31")', '同じデータでコードを実行すれば前任者と同じ表が出るので、数字の出どころを確かめられる']);

  await page.getByRole('link', { name: '次のステップへ進む →' }).click();
  await expect(page).toHaveURL(/#\/step\/058$/);
  await predictChoice(page, 'オフィス街の店');
  await expect(page.locator('.rstep-quiz')).toContainText('store_id');
  // 書き換えずに答え合わせ → 違います。ヒントを1段ずつ見る
  await page.getByRole('button', { name: '答え合わせ' }).click();
  await expect(page.locator('.feedback-fail')).toContainText('違います', SLOW);
  await expect(stage(page, 4)).toHaveCount(0);
  await page.getByRole('button', { name: 'ヒント1を見る' }).click();
  await expect(page.locator('.hint')).toHaveCount(1);
  const original = await page.locator('.editor .cm-content').innerText();
  await setCode(page, original.replace('group_by(category)', 'group_by(store_id)'));
  await page.getByRole('button', { name: '答え合わせ' }).click();
  await expect(page.locator('.feedback-pass')).toContainText('正解', SLOW);
  await expect(page.locator('.output .console')).toContainText('S17');
  await expect(stage(page, 4)).toContainText('S17（千葉駅前店・駅前）で 464,281円');
  await expect(stage(page, 5)).toContainText('引数');
  await answerChecks(page, ['filter() の "2025-12-31" を "2025-12-24" にする', 'オフィス街の店を、年末年始の人員を減らす候補にし、ほかの年の同じ時期でも同じか確かめる']);
  await expect(page.locator('.rule-card')).toHaveCount(0);
});

test('390px 幅：001・002 は横にはみ出さずに操作でき、057・058 は PC の案内のうえ確認に答えられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await step001(page);
  await noPageOverflow(page);
  await step002(page);
  await noPageOverflow(page);

  await page.goto('./#/step/057');
  await predictChoice(page, '画面とまったく同じ表になる');
  await expect(page.getByText('このステップは PC で開いてください')).toBeVisible();
  await answerChecks(page, ['filter(date == "2025-12-31")', '同じデータでコードを実行すれば前任者と同じ表が出るので、数字の出どころを確かめられる']);
  await noPageOverflow(page);

  await page.goto('./#/step/058');
  await predictChoice(page, 'オフィス街の店');
  await expect(page.getByText('このステップは PC で開いてください')).toBeVisible();
  await answerChecks(page, ['filter() の "2025-12-31" を "2025-12-24" にする', 'オフィス街の店を、年末年始の人員を減らす候補にし、ほかの年の同じ時期でも同じか確かめる']);
  await expect(page.locator('.rule-card')).toHaveCount(0);
  await noPageOverflow(page);
});
