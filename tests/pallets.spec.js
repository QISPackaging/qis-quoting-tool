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

test('result cards show overall loaded dimensions and the summary bar shows the pallet footprint', async ({ page }) => {
  const frame = await openPalletTab(page);
  await frame.locator('#mh').fill('1800');
  await frame.locator('#cl').fill('430');
  await frame.locator('#cw').fill('380');
  await frame.locator('#ch').fill('250');
  await frame.locator('#ck').fill('8');
  await frame.locator('#oq').fill('80');
  await frame.locator('#add').click();

  // Full pallet (Stood up, 3 × 430 layers on a 150 pallet = 1440 overall).
  const card = frame.locator('#ordx .pc').first();
  await expect(card).toContainText('1,165 × 1,165 × 1,440 mm overall');
  await expect(card).not.toContainText('overhangs');
  // Order summary bar names the pallet footprint once.
  await expect(frame.locator('#palinfo')).toHaveText('Standard pallet 1,165 × 1,165 mm');
});

test('Save order prompts for a name and posts the full input state to Supabase', async ({ page }) => {
  let posted = null;
  await page.route('**/rest/v1/pallet_calcs*', route => {
    const m = route.request().method();
    if (m === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    if (m === 'POST') { posted = route.request().postDataJSON(); return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
    return route.fulfill({ status: 200, body: '[]' });
  });
  const frame = await openPalletTab(page);
  await frame.locator('#mh').fill('1800');
  await frame.locator('#cl').fill('430');
  await frame.locator('#cw').fill('380');
  await frame.locator('#ch').fill('250');
  await frame.locator('#ck').fill('8');
  await frame.locator('#oq').fill('80');
  await frame.locator('#add').click();

  page.once('dialog', d => d.accept('Vista Print Order'));
  await frame.locator('#saveO').click();
  await expect(frame.locator('#sbt')).toContainText('Saved "Vista Print Order"');
  expect(posted.name).toBe('Vista Print Order');
  expect(posted.payload.lines).toHaveLength(1);
  expect(posted.payload.lines[0].qty).toBe(80);
  expect(posted.payload.f.mh).toBe('1800');
});

test('Load lists saved orders newest first and opening one restores the inputs', async ({ page }) => {
  const payload = {
    f: { ps: 'au', pl: '1165', pw: '1165', ph: '150', pk: '30', cn: '', cl: '', cw: '', ch: '', ck: '', mh: '1800', mk: '', oq: '' },
    mode: 'I', off: {}, U: 1, edge: true, sel: null,
    lines: [{ name: 'Vista cartons', L: 430, W: 380, H: 250, kg: 8, qty: 80, off: {}, sel: null }],
  };
  await page.route('**/rest/v1/pallet_calcs*', route => {
    const url = route.request().url();
    if (url.includes('select=id,name')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
        { id: 'aaa', name: 'Vista Print Order', created_at: '2026-12-03T00:00:00Z', updated_at: '2026-12-04T00:00:00Z' },
        { id: 'bbb', name: 'Older Order', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z' },
      ]) });
    }
    if (url.includes('select=name,payload')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ name: 'Vista Print Order', payload }]) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const frame = await openPalletTab(page);
  await frame.locator('#loadO').click();
  const rows = frame.locator('#savedP .srow');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Vista Print Order');

  await rows.first().locator('[data-open]').click();
  await expect(frame.locator('#sbt')).toContainText('Loaded "Vista Print Order"');
  await expect(frame.locator('#mh')).toHaveValue('1800');
  await expect(frame.locator('#ordx .pc')).toHaveCount(1);
  await expect(frame.locator('#ordx .pc')).toContainText('Vista cartons');
  await expect(frame.locator('#ordx .tot2 b').first()).toHaveText('3');
});

test('Supabase being unreachable shows an error and the calculator keeps working', async ({ page }) => {
  await page.route('**/rest/v1/pallet_calcs*', route => route.abort('failed'));
  const frame = await openPalletTab(page);
  await frame.locator('#mh').fill('1800');
  await frame.locator('#cl').fill('430');
  await frame.locator('#cw').fill('380');
  await frame.locator('#ch').fill('250');

  page.once('dialog', d => d.accept('Doomed Save'));
  await frame.locator('#saveO').click();
  await expect(frame.locator('#sbt')).toContainText('Could not save');

  await frame.locator('#loadO').click();
  await expect(frame.locator('#savedP')).toContainText('Could not load saved orders');
  // Calculator still calculates.
  await expect(frame.locator('#head .big b')).toHaveText('39');
});
