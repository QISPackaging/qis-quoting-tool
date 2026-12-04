const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const products = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'qis_products.json'), 'utf8'));
const appPath = 'file://' + path.join(__dirname, '..', 'index.html');

test.beforeEach(async ({ page }) => {
  await page.route('**/qis_products.json', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(products) })
  );
  await page.route('**/rest/v1/quotes*', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
});

async function openPalletTab(page) {
  await page.goto(appPath);
  await page.locator('button.tab', { hasText: 'Pallet Calculator' }).click();
  return page.frameLocator('#pallet-frame');
}

test('Pallet Calculator tab opens, lazy-loads the iframe, and hides the standalone header', async ({ page }) => {
  await page.goto(appPath);
  // Lazy: no src until the tab is opened.
  expect(await page.locator('#pallet-frame').getAttribute('src')).toBeNull();
  await page.locator('button.tab', { hasText: 'Pallet Calculator' }).click();
  expect(await page.locator('#pallet-frame').getAttribute('src')).toBe('pallet-calculator.html');

  const frame = page.frameLocator('#pallet-frame');
  await expect(frame.locator('#f')).toBeVisible();
  // Embedded mode: the page's own header band is hidden (the tool has its own).
  await expect(frame.locator('header')).toBeHidden();
  // Wide container, like landed/quotes.
  await expect(page.locator('.container')).toHaveClass(/wide/);
  // Auto-height: the iframe grows past its 900px floor from the postMessage.
  await expect.poll(async () => (await page.locator('#pallet-frame').boundingBox()).height).toBeGreaterThan(901);
});

test('430 × 380 × 250 carton, 8 kg, max 1800: On its side fits 40; engine recommends Stood up 39 under the 10% rule', async ({ page }) => {
  const frame = await openPalletTab(page);
  await frame.locator('#cl').fill('430');
  await frame.locator('#cw').fill('380');
  await frame.locator('#ch').fill('250');
  await frame.locator('#ck').fill('8');
  await frame.locator('#mh').fill('1800');

  // "On its side" fits 40 per pallet (10 per layer × 4 layers) in the comparison table.
  const sideRow = frame.locator('#tb tr[data-k="side"]');
  await expect(sideRow).toContainText('On its side');
  await expect(sideRow.locator('td').nth(3)).toHaveText('40');

  // The unchanged 10% rule recommends the steadier Stood up stack (39): 40 is only
  // 2.6% more, under the 10% needed to beat the higher-quality stack.
  await expect(frame.locator('#head .big b')).toHaveText('39');
  await expect(frame.locator('#head .big')).toContainText('stood up');
  await expect(frame.locator('.rec[data-rec="up"]')).toBeVisible();

  // Tapping the On its side row selects it and shows 40 as "your pick".
  await sideRow.click();
  await expect(frame.locator('#head .big b')).toHaveText('40');
  await expect(frame.locator('#head .big')).toContainText('on its side');
  await expect(frame.locator('#head .big')).toContainText('(your pick)');
});

test('two carton sizes via Add carton size: order totals and freight text', async ({ page }) => {
  const frame = await openPalletTab(page);
  await frame.locator('#mh').fill('1800');

  // Size 1: 80 cartons at 40/pallet = 2 pallets.
  await frame.locator('#cn').fill('RSC 430');
  await frame.locator('#cl').fill('430');
  await frame.locator('#cw').fill('380');
  await frame.locator('#ch').fill('250');
  await frame.locator('#ck').fill('8');
  await frame.locator('#oq').fill('80');
  await frame.locator('#add').click();

  // Size 2: 10 small cartons — comfortably one pallet.
  await frame.locator('#cl').fill('400');
  await frame.locator('#cw').fill('300');
  await frame.locator('#ch').fill('200');
  await frame.locator('#ck').fill('5');
  await frame.locator('#oq').fill('10');
  await frame.locator('#add').click();

  // Order total bar: 80 at 39/pallet (recommended Stood up) = 3 pallets, + 1 = 4.
  const totals = frame.locator('#ordx .tot2');
  await expect(totals.locator('b').first()).toHaveText('4');
  await expect(totals).toContainText('90');
  await expect(totals).toContainText('2 carton sizes');

  // Freight text ready to copy.
  const ft = await frame.locator('#ft').textContent();
  expect(ft.startsWith('Pallet freight:')).toBeTruthy();
  expect(ft).toContain('4 pallets');
  expect(ft).toContain('90 cartons');
});

test('switching back to the Calculator tab still works after using the pallet tab', async ({ page }) => {
  const frame = await openPalletTab(page);
  await expect(frame.locator('#f')).toBeVisible();
  await page.locator('button.tab', { hasText: /^Calculator$/ }).click();
  await expect(page.locator('#business-name')).toBeVisible();
  await expect(page.locator('#tab-pallets')).toBeHidden();
  // And back again — iframe keeps its state (already loaded).
  await page.locator('button.tab', { hasText: 'Pallet Calculator' }).click();
  await expect(frame.locator('#f')).toBeVisible();
});
