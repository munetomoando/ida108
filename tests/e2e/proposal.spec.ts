import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { walkStep } from './walk';

// 提案1枚と持ち寄り。1人目のブラウザで図を2つ保存して持ち寄りファイルを書き出し、
// 別のブラウザの状態（新しいコンテキスト。localStorage は空）で読み込んで、提案に図を選び、印刷の表示で1ページになることを確かめる。
// 取り違えたファイル（進捗ファイル）は断り、今の図とカードは変わらない。文が長すぎるときは A4 の注意が出る
test.describe.configure({ timeout: 180_000 });
const OVERFLOW = 'A4 1枚に収まりません。文を短くしてください';
const MM = 96 / 25.4;
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

async function shareFrom(page: Page): Promise<string> {
  await page.goto('./#/proposal');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: '持ち寄りファイルを書き出す' }).click();
  const file = await dl;
  return readFileSync((await file.path())!, 'utf8');
}

async function load(page: Page, name: string, text: string) {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
}

/** 印刷の表示にして、紙面だけが出て1ページに収まることを確かめる */
async function expectOnePage(page: Page) {
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.site-footer')).toBeHidden();
  await expect(page.getByRole('button', { name: '印刷する' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'グループで持ち寄る' })).toBeHidden();
  const sheet = page.locator('.proposal-sheet');
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(273 * MM);
  expect(box.width).toBeLessThanOrEqual(186 * MM + 1);
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
  expect(pages(pdf)).toBe(1);
  await page.emulateMedia({ media: 'screen' });
}

test('図を2つ保存 → 持ち寄りファイルを書き出し → 別のブラウザで読み込み → 提案に図を選び、印刷で1ページ', async ({ browser }) => {
  // 1人目：ステップ23 を終えて図を2つ保存し、ステップ24 を終えて第3回のカードを手に入れる
  const a = await browser.newContext({ acceptDownloads: true });
  const pa = await a.newPage();
  await pa.goto('./#/');
  await walkStep(pa, '023');
  const save = pa.getByRole('button', { name: '図を保存' });
  await save.click();
  await expect(pa.getByText('図を保存しました。')).toBeVisible();
  await save.click(); // 同じ図をもう一度保存しても、重ねて保存しない
  await pa.getByLabel('色分けの列').selectOption(''); // 色分けを外した別の図
  await save.click();
  await walkStep(pa, '024'); // 第3回の最後のステップ。第3回の分析カードが手に入る
  await pa.goto('./#/cards');
  await expect(pa.locator('.figure-item')).toHaveCount(2);

  await pa.goto('./#/proposal');
  await expect(pa.getByRole('link', { name: '提案1枚' })).toHaveAttribute('aria-current', 'page');
  await expect(pa.locator('.pr-check input:checked')).toHaveCount(3); // 第3回のカードと、図2つ
  const text = await shareFrom(pa);
  const file = JSON.parse(text);
  expect(file.kind).toBe('ida108-share');
  expect(file.version).toBe(1);
  expect(file.cards.map((c: { week: number }) => c.week)).toEqual([3]);
  expect(file.figures).toHaveLength(2);

  // 2人目（代表）：まっさらなブラウザで読み込む
  const b = await browser.newContext();
  const pb = await b.newPage();
  await pb.goto('./#/proposal');
  await expect(pb.getByText('まだ保存した図はありません。')).toBeVisible();

  // 進捗ファイルを取り違えて読み込むと断る
  const progress = JSON.stringify({ version: 1, steps: { '001': { done: true, answers: {}, checks: {} } } });
  await load(pb, 'ida108-progress.json', progress);
  await expect(pb.getByRole('status')).toContainText('これは進捗のファイルです');
  await expect(pb.locator('.pr-figure')).toHaveCount(0);

  await load(pb, 'share.json', text);
  await expect(pb.getByRole('status')).toContainText('3件足しました');
  await expect(pb.locator('.pr-figure')).toHaveCount(2);
  await expect(pb.locator('.pr-card.is-shared')).toContainText('持ち寄り');
  await expect(pb.locator('.pr-card.is-shared')).toContainText('第3回');
  // 2回読み込んでも増えない。読み込んでも進捗は変わらない
  await load(pb, 'share.json', text);
  await expect(pb.getByRole('status')).toContainText('すでに読み込み済み');
  await expect(pb.locator('.pr-figure')).toHaveCount(2);
  await expect(pb.getByRole('link', { name: /進捗 0\/108/ })).toBeVisible();

  // 提案を書き、図を選ぶ（グループ名と役割の欄はあり、氏名の欄はない）
  await expect(pb.getByLabel(/^氏名/)).toHaveCount(0);
  await expect(pb.locator('.pr-form').getByRole('textbox')).toHaveCount(6); // グループ名・役割・結論・数字・打ち手・注意点
  await pb.getByLabel('グループ名').fill('3班');
  await pb.getByLabel(/^役割/).fill('結論と打ち手の担当、根拠の図と数字の担当、注意点の担当');
  await pb.getByLabel(/^1\. 結論/).fill('値引きの日は、暑い日のアイスの売上を伸ばしている。暑い日の値引きを続ける。');
  await pb.locator('.pr-figure input').nth(1).check();
  await pb.getByLabel(/^3\. 数字/).fill('最高気温20度以上の日のアイスの売上（sales_weather.csv）。');
  await pb.getByLabel(/^4\. 打ち手/).fill('気温の予報が高い日に、アイスの値引きを行う。');
  await pb.getByLabel(/^5\. 注意点/).fill('値引きの日の選び方に偏りがないかは、このデータだけでは言えない。');
  await expect(pb.locator('.proposal-sheet img')).toBeVisible();
  await expect(pb.locator('.proposal-sheet')).toContainText('3班');
  await expect(pb.getByText(OVERFLOW)).toHaveCount(0);

  // 書いた内容は、開き直しても残る
  await pb.reload();
  await expect(pb.getByLabel('グループ名')).toHaveValue('3班');
  await expect(pb.locator('.pr-figure input').nth(1)).toBeChecked();
  await expect(pb.getByText(OVERFLOW)).toHaveCount(0);
  await expectOnePage(pb);

  await a.close();
  await b.close();
});

test('「この図を消す」は画面の中で確かめてから消す', async ({ page }) => {
  await page.goto('./#/');
  await walkStep(page, '023');
  await page.getByRole('button', { name: '図を保存' }).click();
  await page.goto('./#/cards');
  await expect(page.locator('.figure-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'この図を消す' }).click();
  await expect(page.getByText('この図を消しますか。消すと元に戻せません。')).toBeVisible();
  await page.getByRole('button', { name: 'やめる' }).click();
  await expect(page.locator('.figure-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'この図を消す' }).click();
  await page.getByRole('button', { name: '消す', exact: true }).click();
  await expect(page.locator('.figure-item')).toHaveCount(0);
});

test('進捗の画面で持ち寄りファイルを読み込むと断り、同じファイルを選び直しても理由が出る', async ({ page }) => {
  await page.goto('./#/progress');
  await expect(page.getByText('書き出すのは進捗だけです。')).toBeVisible();
  const share = JSON.stringify({ kind: 'ida108-share', version: 1, cards: [], figures: [] });
  for (let i = 0; i < 2; i++) {
    await page.locator('input[type="file"]').setInputFiles({ name: 'share.json', mimeType: 'application/json', buffer: Buffer.from(share) });
    await expect(page.getByRole('status')).toContainText('これは持ち寄りファイルです');
    await expect(page.locator('input[type="file"]')).toHaveValue('');
  }
});

test('文が長すぎると A4 の注意が出て、短くすると消える', async ({ page }) => {
  await page.goto('./#/proposal');
  await expect(page.getByText(OVERFLOW)).toHaveCount(0);
  const long = '広告費を下げる交渉をし、まとまらなければ見送る。'.repeat(20);
  for (const label of [/^1\. 結論/, /^3\. 数字/, /^4\. 打ち手/, /^5\. 注意点/]) await page.getByLabel(label).fill(long);
  await expect(page.getByText(OVERFLOW)).toBeVisible();
  // 注意が出るときは、実際に印刷しても1ページに収まらない
  await page.emulateMedia({ media: 'print' });
  expect(pages(await page.pdf({ format: 'A4', preferCSSPageSize: true }))).toBeGreaterThan(1);
  await page.emulateMedia({ media: 'screen' });
  for (const label of [/^1\. 結論/, /^3\. 数字/, /^4\. 打ち手/, /^5\. 注意点/]) await page.getByLabel(label).fill('短い文。');
  await expect(page.getByText(OVERFLOW)).toHaveCount(0);
  await expectOnePage(page);
});

test('390px 幅でも画面が横にはみ出さない（紙面の見本は枠の中でスクロールする）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./#/proposal');
  await expect(page.getByRole('heading', { name: '提案1枚', level: 1 })).toBeVisible();
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1]);
});
