import { expect, test, type Page } from '@playwright/test';

test.setTimeout(90_000);

async function setupLocal(page: Page) {
  await page.goto('/?local=1');
  await page.getByRole('button', { name: 'Create your store', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Set up this device', exact: true });
  await dialog.getByLabel('Business name', { exact: true }).fill('DEMO TECH');
  await dialog.getByLabel(/^Owner PIN/).fill('98765432');
  await dialog.getByLabel('Confirm owner PIN', { exact: true }).fill('98765432');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Create device workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Point of sale/, level: 1 })).toBeVisible();
}

test('sidebar fold, skeleton loading shimmer, and overview analytics animations work smoothly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await setupLocal(page);

  // Verify desktop sidebar fold/expand choreography and persistence.
  const sidebar = page.locator('.sidebar');
  const initialBox = await sidebar.boundingBox();
  expect(initialBox?.width).toBeGreaterThan(200);

  await page.getByRole('button', { name: 'Collapse navigation', exact: true }).click();
  await expect(page.locator('.app')).toHaveClass(/sidebar-folded/);
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(79);

  await page.getByRole('button', { name: 'Expand navigation', exact: true }).click();
  await expect(page.locator('.app')).not.toHaveClass(/sidebar-folded/);
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBeGreaterThan(200);

  // Delay the Management chunk briefly to verify the bento skeleton shimmer loader.
  let delayed = false;
  await page.route('**/assets/Management-*.js', async (route) => {
    if (!delayed) {
      delayed = true;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    await route.continue();
  });

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: /^Overview/ }).click();
  await expect(page.locator('.workspace-loading-shell')).toBeVisible();
  await expect(page.locator('.skeleton-kpi-grid')).toBeVisible();
  await expect(page.locator('.skeleton-chart-card')).toBeVisible();

  // After loading resolves, verify Business overview, animated metrics, and charts.
  await expect(page.getByRole('heading', { name: 'Business overview', level: 1 })).toBeVisible();
  await expect(page.locator('.route-progress-bar')).toBeAttached();
  await expect(page.locator('.overview-graph-series-draw')).toBeVisible();
  await expect(page.locator('.payment-donut')).toBeVisible();
  await expect(page.locator('.stat-card .animated-metric-value').first()).toContainText('Rs.');

  // Switch date range and verify Reports page also renders animated charts cleanly.
  await page.getByLabel('Date range', { exact: true }).selectOption('week');
  await expect(page.locator('.overview-graph-series-draw')).toBeVisible();

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: /^Reports/ }).click();
  await expect(page.getByRole('heading', { name: 'Reports & insights', level: 1 })).toBeVisible();
  await expect(page.locator('.management-reports-grid .overview-graph-series-draw')).toBeVisible();
  await expect(page.locator('.management-reports-grid .payment-donut')).toBeVisible();

  // Ensure refresh button works and zero horizontal overflow occurs on desktop & mobile.
  await page.getByRole('button', { name: 'Refresh workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Reports & insights', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
