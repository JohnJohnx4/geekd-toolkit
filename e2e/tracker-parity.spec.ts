import { test, expect } from '@playwright/test';
import { LocalFixtures } from './local-fixtures';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test('manager can reach staff workflows at desktop and tablet widths', async ({ page }) => {
  const fixtures = new LocalFixtures();
  await fixtures.setup();
  try {
    const actor = await fixtures.actor('manager');
    await page.route('**/*', (route) =>
      ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
        ? route.continue()
        : route.abort(),
    );
    await page.goto('/');
    await page.getByRole('textbox', { name: /^Email/ }).fill(actor.email);
    await page.getByLabel(/^Password/).fill(actor.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Buy dashboard' })).toBeVisible();
    await expect(page.getByText('Avg payout', { exact: true })).toBeVisible();
    await page.goto('/loot-tracker/BuyLog');
    await expect(page.getByRole('group', { name: 'Buy display' })).toBeVisible();
    await expect(page.getByText('Loading buy log...')).toHaveCount(0);
    const review = page.getByRole('button', { name: 'Review payments', exact: true });
    if (process.env.CHECK_IMPORTED_HOLDS) await expect(review).toBeVisible();
    if (await review.isVisible()) {
      await review.click();
      await page.getByRole('button', { name: 'Open Buy', exact: true }).first().click();
      const modal = page.getByRole('dialog').last();
      await expect(modal.getByText(/Historical payment needs manager review/)).toBeVisible();
      await expect(modal.getByRole('button', { name: 'Review payment', exact: true })).toBeEnabled();
      await expect(modal.getByRole('button', { name: 'Add Cash', exact: true })).toHaveCount(0);
    }
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [path, label] of [
        ['Consignment', 'Consign card'],
        ['EmployeeTrades', 'Record trade'],
        ['CardShow', 'Log transaction'],
        ['SinglesInventory', 'New adjustment'],
      ]) {
        await page.goto('/loot-tracker/' + path);
        await page.getByRole('button', { name: label, exact: true }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(page.getByRole('progressbar')).toHaveCount(0);
        await expect(page.getByText('Retry', { exact: true })).toHaveCount(0);
      }
      await page.goto('/loot-tracker/SafeCashLog/Counts');
      await expect(page.getByText('Estimated safe total', { exact: true })).toBeVisible();
      await page.getByRole('tab', { name: 'Cash Logs' }).click();
      await expect(page.getByRole('button', { name: 'New Entry' })).toBeVisible();
      await page.goto('/loot-tracker/CompletedBuys');
      await expect(page.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await page.goto('/loot-tracker/Analytics');
      await expect(page.getByText('Paid by month', { exact: true })).toBeVisible();
    }
  } finally {
    await fixtures.cleanup();
  }
});
