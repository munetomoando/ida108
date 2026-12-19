import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// webR の起動とパッケージの読み込みに時間がかかるため、このファイルだけタイムアウトを長くとる
test.describe.configure({ timeout: 300_000 });
const SLOW = { timeout: 180_000 };

// 実行時に *.r-wasm.org へ通信しないことを確かめる（止めても動き、1件も出ていない）
async function blockExternal(page: Page) {
  const external: string[] = [];
  await page.route('**/*.r-wasm.org/**', (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  page.on('request', (r) => { if (/r-wasm\.org/.test(r.url())) external.push(r.url()); });
  return external;
}

async function setCode(page: Page, code: string) {
  const editor = page.locator('.editor .cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

const editorText = (page: Page) => page.locator('.editor .cm-content').innerText();

async function openAndRun(page: Page) {
  await page.goto('./#/dev/r');
  await page.getByRole('button', { name: '実行', exact: true }).click();
  await expect(page.locator('.output .console')).toContainText('total', SLOW);
}

test('①外部の webR を止めても、実行すると表と図が出る', async ({ page }) => {
  const external = await blockExternal(page);
  const t0 = Date.now();
  await openAndRun(page);
  await expect(page.locator('.output .console')).toContainText('弁当');
  await expect(page.locator('.output canvas.plot')).toHaveCount(1);
  console.log(`webR の起動から最初の結果まで ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  expect(external).toEqual([]);
  // 「図を保存」で PNG を渡す
  await page.getByRole('button', { name: '図を保存' }).click();
  expect(await page.evaluate(() => (window as unknown as { __figure?: string }).__figure)).toMatch(/^data:image\/png;base64,/);
});

test('②edit のクイズ：正しく書き換えると「正解」、別の列にすると不正解の説明', async ({ page }) => {
  await blockExternal(page);
  await openAndRun(page);
  const original = await editorText(page);
  expect(original).toContain('sum(sales_yen)');

  await setCode(page, original.replace('sum(sales_yen)', 'sum(promo)'));
  await page.getByRole('button', { name: '答え合わせ' }).click();
  await expect(page.locator('.feedback-fail')).toContainText('違います', SLOW);
  await expect(page.getByText('正解です')).toHaveCount(0);

  await page.getByRole('button', { name: /ヒント1/ }).click();
  await expect(page.locator('.hint')).toHaveCount(1);

  await setCode(page, original.replace('sum(sales_yen)', 'sum(customers)'));
  await page.getByRole('button', { name: '答え合わせ' }).click();
  await expect(page.locator('.feedback-pass')).toContainText('正解', SLOW);
  // 正解したら answerFrom（by_cat$total[1]）の値で onDone が呼ばれる
  await expect.poll(() => page.evaluate(() => (window as unknown as { __answer?: unknown }).__answer)).toEqual(expect.any(Number));
});

test('③閉じかっこを消すと日本語の説明が出て、「最初のコードに戻す」で元に戻る', async ({ page }) => {
  await blockExternal(page);
  await page.goto('./#/dev/r');
  const original = await editorText(page);
  await setCode(page, original.replace('summarise(total = sum(sales_yen))', 'summarise(total = sum(sales_yen)'));
  await page.getByRole('button', { name: '実行', exact: true }).click();
  const err = page.locator('.feedback-error');
  await expect(err).toBeVisible(SLOW);
  await expect(err).toContainText('かっこ');
  await page.getByRole('button', { name: '最初のコードに戻す' }).click();
  expect(await editorText(page)).toBe(original);
  await page.getByRole('button', { name: '実行', exact: true }).click();
  await expect(page.locator('.output .console')).toContainText('total', SLOW);
});

test('④無限ループで固まっても「R を再起動」で次の実行ができる', async ({ page }) => {
  await blockExternal(page);
  await openAndRun(page);
  const original = await editorText(page);
  await setCode(page, 'while (TRUE) {}');
  await page.getByRole('button', { name: '実行', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '実行中' })).toBeVisible();
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'R を再起動' }).click();
  await page.getByRole('button', { name: '最初のコードに戻す' }).click();
  expect(await editorText(page)).toBe(original);
  await page.getByRole('button', { name: '実行', exact: true }).click();
  await expect(page.locator('.output .console')).toContainText('弁当', SLOW);
  await expect(page.locator('.output canvas.plot')).toHaveCount(1);
});

// R の起動が終わらない場合（回線が細い）。確認の選択肢は R を待たずに答えられる
test('⑤R の起動が終わらなくても、選択肢のクイズに正解するとすぐ完了する', async ({ page }) => {
  await page.route('**/webr/**', () => { /* 応答しない（起動が終わらない） */ });
  await page.goto('./#/dev/r?quiz=choice');
  await page.getByLabel('group_by(category)', { exact: true }).check();
  await page.getByRole('button', { name: '答え合わせ' }).click();
  await expect(page.getByText('正解です。')).toBeVisible();
  await expect(page.getByTestId('dev-done')).toBeVisible({ timeout: 5_000 });
  expect(await page.evaluate(() => (window as unknown as { __answer?: unknown }).__answer)).toBeNull();
});

// R が起動しない場合（webR 本体を取れない）。「実行」では R のエラーと取り違えない文言で伝える
test('⑥R が起動しないまま「実行」を押すと、起動できなかったことを伝える', async ({ page }) => {
  await page.route('**/webr/**', (route) => route.abort());
  await page.goto('./#/dev/r');
  await page.getByRole('button', { name: '実行', exact: true }).click();
  const err = page.locator('.feedback-error');
  await expect(err).toContainText('R を起動できませんでした', SLOW);
  await expect(err).not.toContainText('R がエラーを出しました');
  await expect(page.getByRole('button', { name: 'もう一度試す' })).toBeVisible();
});
