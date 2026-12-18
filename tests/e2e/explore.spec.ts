import { expect, test } from '@playwright/test';

const firstCell = (page: import('@playwright/test').Page) => page.locator('.data-table tbody tr:first-child td').first();

test('並べ替えの段を変えると表の1行目が変わり、goal に一致すると「できました」が出る', async ({ page }) => {
  await page.goto('./#/dev/explore');
  await expect(page.getByTestId('row-count')).toContainText('全 100 行');
  await expect(page.locator('.data-table tbody tr')).toHaveCount(50);
  const before = await firstCell(page).innerText();
  expect(before).toBe('2024-01-01');
  await expect(page.getByText('できました')).toHaveCount(0);

  // 列だけ変える（小さい順）：1行目が変わるが、goal にはまだ一致しない
  await page.getByLabel('並べ替える列 1').selectOption('sales_yen');
  await expect(firstCell(page)).not.toHaveText(before);
  await expect(page.getByText('できました')).toHaveCount(0);

  // 大きい順にすると goal に一致する
  await page.getByLabel('並べ替えの向き 1').selectOption('desc');
  await expect(page.getByText('できました')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __answer?: unknown }).__answer)).toEqual(expect.any(Number));

  // R のコードは閉じた欄
  const peek = page.locator('details.rpeek');
  await expect(peek).not.toHaveAttribute('open', '');
  await peek.locator('summary').click();
  await expect(peek).toContainText('arrange(desc(sales_yen))');
});

test('幅 390px で表が横にスクロールでき、ページ全体ははみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./#/dev/explore');
  const box = page.locator('.data-table-scroll');
  await expect(box).toBeVisible();
  const m = await page.evaluate(() => {
    const el = document.querySelector('.data-table-scroll') as HTMLElement;
    el.scrollLeft = 80;
    return { cw: el.clientWidth, sw: el.scrollWidth, left: el.scrollLeft, docSw: document.documentElement.scrollWidth, docCw: document.documentElement.clientWidth };
  });
  expect(m.sw).toBeGreaterThan(m.cw);
  expect(m.left).toBeGreaterThan(0);
  expect(m.docSw).toBeLessThanOrEqual(m.docCw);
});
