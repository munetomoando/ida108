import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const FICTION = 'Open24H と取引先・競合は架空の会社で、売上などの社内のデータは教材用に作ったものです。';
const SLOW = { timeout: 120_000 };

async function answerCheck(page: Page, label: string) {
  await page.getByLabel(label, { exact: true }).check();
  await page.getByRole('button', { name: '答え合わせ' }).click();
  await expect(page.getByText('正解です。')).toBeVisible();
}

test('見本ステップ（画面の操作）を最後まで進めると完了になり、目次に完了の印が出る', async ({ page }) => {
  await page.goto('./#/dev/step/explore');
  await expect(page.getByText(FICTION)).toBeVisible();
  // 予想に答えるまで、操作・実行は開かない
  await expect(page.locator('.explore')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '結果' })).toHaveCount(0);

  await page.getByLabel('予想する数').fill('500000');
  await page.getByRole('button', { name: '予想を決める' }).click();
  await expect(page.locator('.explore')).toBeVisible();
  await expect(page.getByRole('heading', { name: '結果' })).toHaveCount(0);

  await page.getByLabel('並べ替える列 1').selectOption('sales_yen');
  await page.getByLabel('並べ替えの向き 1').selectOption('desc');
  await expect(page.getByText('できました')).toBeVisible();

  // 結果は予想と答えの並び。種明かし・命名・確認も開く
  await expect(page.getByRole('heading', { name: '結果' })).toBeVisible();
  await expect(page.locator('.predict-compare')).toContainText('500,000');
  await expect(page.getByText(/売上がいちばん大きい日は [\d,]+ 円でした/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '種明かしと命名' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '確認' })).toBeVisible();

  await answerCheck(page, '大きい順');
  await expect(page.getByText('このステップは完了です。')).toBeVisible();

  await page.goto('./#/');
  await expect(page.locator('.step-list li.is-done')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /進捗 1\/108/ })).toBeVisible();
});

test('R が起動しなくても、確認に答えて完了できる（R の欄には「もう一度試す」）', async ({ page }) => {
  await page.route('**/webr/**', (route) => route.abort());
  await page.goto('./#/dev/step/r');
  await expect(page.getByText(FICTION)).toBeVisible();
  await page.getByLabel('弁当', { exact: true }).check();
  await page.getByRole('button', { name: '予想を決める' }).click();
  await expect(page.getByRole('button', { name: 'もう一度試す' })).toBeVisible(SLOW);
  await page.getByRole('button', { name: 'R を使わずに先へ進む' }).click();
  await expect(page.getByText('値を表示できません')).toBeVisible();
  await answerCheck(page, 'group_by()');
  await expect(page.getByText('このステップは完了です。')).toBeVisible();

  // 再訪（再読み込み）しても、結果・種明かし・確認がそのまま見える
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: '結果' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '種明かしと命名' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '確認' })).toBeVisible();
  await expect(page.getByText('このステップは完了です。')).toBeVisible();
});

test('R の起動が終わらない（失敗もしない）ときも、先へ進んで確認に答えられる', async ({ page }) => {
  await page.route('**/webr/**', () => { /* 応答しない */ });
  await page.goto('./#/dev/step/r');
  await page.getByLabel('弁当', { exact: true }).check();
  await page.getByRole('button', { name: '予想を決める' }).click();
  await page.getByRole('button', { name: 'R を使わずに先へ進む' }).click();
  await expect(page.getByText('値を表示できません')).toBeVisible();
  await answerCheck(page, 'group_by()');
  await expect(page.getByText('このステップは完了です。')).toBeVisible();
});

test('幅 390px で R のステップを開くと PC で開く案内が出て、確認の4択は答えられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./#/dev/step/r');
  await page.getByLabel('弁当', { exact: true }).check();
  await page.getByRole('button', { name: '予想を決める' }).click();
  await expect(page.getByText('このステップは PC で開いてください')).toBeVisible();
  await expect(page.locator('.editor')).toHaveCount(0);
  await answerCheck(page, 'group_by()');
  await expect(page.getByText('このステップは完了です。')).toBeVisible();
});

// weeks.json にあって content/steps に本体のない最初の番号。回の教材が増えても、まだない番号で確かめる。
// 108 ステップがすべてそろうと見つからずに落ちるので、そのときはこのテストを、目次の番号を消した fixture で確かめる形に書き直す
const missingId = (): string | undefined => {
  const cat = JSON.parse(readFileSync('content/weeks.json', 'utf8')) as { weeks: { steps: { id: string }[] }[] };
  return cat.weeks.flatMap((w) => w.steps.map((s) => s.id)).find((id) => !existsSync(`content/steps/${id}.json`));
};

test('目次にあって本体のないステップは「準備中」と出る', async ({ page }) => {
  const id = missingId();
  expect(id, '本体のないステップがありません（108 ステップがそろったら、このテストを書き直す）').toBeDefined();
  await page.goto(`./#/step/${id}`);
  await expect(page.getByText('このステップは準備中です。')).toBeVisible();
});

test('目次にない番号のステップは「見つかりません」と出る', async ({ page }) => {
  await page.goto('./#/step/999');
  await expect(page.getByText('ステップ 999 は見つかりません。')).toBeVisible();
});
