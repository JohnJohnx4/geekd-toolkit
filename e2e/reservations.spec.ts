import { execFileSync } from 'node:child_process';
import { test, expect, type Page } from '@playwright/test';
import { LocalFixtures, type Actor } from './local-fixtures';

const fixtures = new LocalFixtures();
const ids: string[] = [];
let employee: Actor, other: Actor, admin: Actor;

async function seed(table: string, data: Record<string, unknown>) {
  const response = await fixtures.api.post(`/rest/v1/${table}`, { headers: { Prefer: 'return=representation' }, data });
  if (!response.ok()) throw new Error(`Reservation fixture failed: ${table} (${response.status()})`);
  const record = (await response.json())[0];
  if (record.id) ids.push(record.id);
  return record;
}

async function login(page: Page, actor: Actor) {
  await page.context().route('**/*', route => ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  await page.goto('/');
  await page.getByRole('textbox', { name: /^Email/ }).fill(actor.email);
  await page.getByLabel(/^Password/).fill(actor.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/loot-tracker\/?$/);
  await page.goto('/reservations');
  await expect(page.getByRole('heading', { name: 'Upcoming Release Reservations', exact: true })).toBeVisible();
}

test.beforeAll(async () => {
  await fixtures.setup();
  employee = await fixtures.actor('staff'); other = await fixtures.actor('lead'); admin = await fixtures.actor('manager');
});

test.afterAll(async () => {
  if (ids.some(id => !/^[\da-f-]{36}$/i.test(id))) throw new Error('Unsafe reservation fixture cleanup.');
  if (ids.length) {
    const values = ids.map(id => `'${id}'`).join(',');
    execFileSync('docker', ['exec', '-i', 'supabase_db_geekd-toolkit', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
      encoding: 'utf8', input: `begin; set local session_replication_role=replica;
        delete from public.reservation_products where reservation_id in (${values}) or product_id in (${values});
        delete from public.reservations where id in (${values}) or release_id in (${values});
        delete from public.release_products where id in (${values}) or release_id in (${values});
        delete from public.releases where id in (${values});
        delete from public.loot_activity_events where metadata->>'record_id' in (${values})
          or metadata->'after'->>'reservation_id' in (${values}) or metadata->'before'->>'reservation_id' in (${values})
          or metadata->'after'->>'release_id' in (${values}) or metadata->'before'->>'release_id' in (${values}); commit;`,
    });
  }
  await fixtures.cleanup();
});

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`reservation queue, employee cancellation, and typed archive deletion at ${viewport.width}px`, async ({ browser }) => {
    const prefix = `E2E ${fixtures.runId} ${viewport.width}`;
    const release = await seed('releases', { title: `${prefix} Release`, game: 'Magic: The Gathering', release_date: '2027-01-01' });
    const archived = await seed('releases', { title: `${prefix} Archived`, game: 'Magic: The Gathering', is_active: false });
    const box = await seed('release_products', { release_id: release.id, name: 'Booster Box', release_date: '2027-01-01', sort_order: 0 });
    const bundle = await seed('release_products', { release_id: release.id, name: 'Bundle', release_date: '2027-01-02', sort_order: 1 });
    await seed('release_products', { release_id: archived.id, name: 'Archived product' });
    const first = await seed('reservations', { release_id: release.id, user_id: employee.id, employee_name: 'First Employee', employee_contact: employee.email });
    const second = await seed('reservations', { release_id: release.id, user_id: other.id, employee_name: 'Second Employee', employee_contact: other.email });
    await seed('reservation_products', { reservation_id: first.id, product_id: box.id, quantity: 2, created_at: '2026-12-01T10:00:00Z' });
    await seed('reservation_products', { reservation_id: second.id, product_id: box.id, quantity: 1, created_at: '2026-12-02T10:00:00Z' });
    await seed('reservation_products', { reservation_id: second.id, product_id: bundle.id });
    const managerContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5174', viewport });
    const employeeContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5174', viewport });
    try {
      const page = await managerContext.newPage(); await login(page, admin);
      await page.getByRole('tab', { name: 'Reservation Queue', exact: true }).click();
      await expect(page.getByRole('combobox', { name: 'Sort', exact: true })).toHaveText(/Game \/ Release \/ Product/);
      const region = page.getByRole('region', { name: release.title, exact: true });
      const product = region.getByRole('region', { name: 'Booster Box', exact: true });
      await expect(product.getByRole('listitem').nth(0)).toContainText('First Employee');
      await expect(product.getByRole('listitem').nth(1)).toContainText('Second Employee');
      await expect(product.getByRole('heading', { name: 'Booster Box', exact: true })).toHaveCount(1);
      await product.getByRole('combobox', { name: 'Status for First Employee - Booster Box', exact: true }).click();
      await page.getByRole('option', { name: 'Set aside', exact: true }).click();
      await expect.poll(async () => (await fixtures.rows<{ status: string }>('reservation_products', `reservation_id=eq.${first.id}&product_id=eq.${box.id}&select=status`))[0]?.status).toBe('set_aside');
      await region.scrollIntoViewIfNeeded();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await region.screenshot({ path: `../work/reservation-queue-${viewport.width}.png` });
      if (viewport.width < 600) await expect(page.getByRole('combobox', { name: 'Jump to', exact: true })).toBeVisible();

      const ownPage = await employeeContext.newPage(); await login(ownPage, employee);
      await expect(ownPage.getByRole('tab', { name: 'Reservation Queue', exact: true })).toHaveCount(0);
      await ownPage.getByRole('button').filter({ hasText: release.title }).click();
      const editor = ownPage.getByRole('dialog', { name: 'Edit Reservation', exact: true });
      await editor.getByRole('button', { name: 'Cancel request', exact: true }).click();
      let confirmation = ownPage.getByRole('dialog', { name: 'Cancel reservation request?', exact: true });
      await confirmation.getByRole('button', { name: 'Keep request', exact: true }).click();
      await editor.getByRole('button', { name: 'Cancel request', exact: true }).click();
      confirmation = ownPage.getByRole('dialog', { name: 'Cancel reservation request?', exact: true });
      await confirmation.getByRole('button', { name: 'Cancel request', exact: true }).click();
      await expect.poll(async () => (await fixtures.rows<{ status: string }>('reservation_products', `reservation_id=eq.${first.id}&select=status`)).map(row => row.status)).toEqual(['canceled']);
      await page.getByRole('button', { name: 'Refresh', exact: true }).click();
      await expect(region.getByText('First Employee x2', { exact: true })).toHaveCount(0);
      await page.getByRole('checkbox', { name: 'Show canceled', exact: true }).check();
      await expect(region.getByText('First Employee x2', { exact: true })).toBeVisible();
      const firstRow = product.getByRole('listitem', { name: 'First Employee, Booster Box', exact: true });
      await firstRow.getByText('First Employee x2', { exact: true }).click();
      await expect(firstRow.getByRole('combobox')).toHaveCount(1);
      await expect(firstRow.getByRole('combobox', { name: 'Request status', exact: true })).toHaveCount(0);
      await firstRow.getByRole('combobox').click();
      await page.getByRole('option', { name: 'Pending', exact: true }).click();
      await expect.poll(async () => (await fixtures.rows<{ status: string }>('reservation_products', `reservation_id=eq.${first.id}&select=status`))[0]?.status).toBe('pending');

      await page.getByRole('tab', { name: 'Manage Releases', exact: true }).click();
      await page.getByRole('textbox', { name: 'Search releases', exact: true }).fill(archived.title);
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByRole('button', { name: 'Delete archived release', exact: true }).click();
      const deletion = page.getByRole('dialog', { name: 'Delete archived release?', exact: true });
      await expect(deletion.getByRole('button', { name: 'Delete permanently', exact: true })).toBeDisabled();
      await deletion.getByRole('textbox', { name: 'Type DELETE to confirm', exact: true }).fill('delete');
      await expect(deletion.getByRole('button', { name: 'Delete permanently', exact: true })).toBeDisabled();
      await deletion.getByRole('textbox', { name: 'Type DELETE to confirm', exact: true }).fill('DELETE');
      await deletion.getByRole('button', { name: 'Delete permanently', exact: true }).click();
      await expect.poll(async () => (await fixtures.rows('releases', `id=eq.${archived.id}&select=id`)).length).toBe(0);
      await expect.poll(async () => (await fixtures.rows('release_products', `release_id=eq.${archived.id}&select=id`)).length).toBe(0);
    } finally { await managerContext.close(); await employeeContext.close(); }
  });
}
