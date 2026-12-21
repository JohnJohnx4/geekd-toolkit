import { randomInt } from 'node:crypto';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { LocalFixtures, type Actor } from './local-fixtures';

const fixtures = new LocalFixtures();
let intake: Actor;
let supervisor: Actor;
let game: string;

async function login(page: Page, actor: Actor) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Use a password', exact: true }).click();
  await page.getByRole('textbox', { name: /^Email/ }).fill(actor.email);
  await page.getByLabel(/^Password/).fill(actor.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/loot-tracker\/?$/);
}

async function localOnly(context: BrowserContext) {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort();
  });
}

test.beforeAll(async () => {
  await fixtures.setup();
  intake = await fixtures.actor('staff');
  supervisor = await fixtures.actor('card_supervisor');
  const games = await fixtures.rows<{ name: string }>('loot_buy_categories', 'is_active=eq.true&is_buying=eq.true&select=name&order=sort_order.asc&limit=1');
  if (!games.length) throw new Error('Enable at least one buying TCG in local Admin Controls before running this suite.');
  game = games[0].name;
});

test.afterAll(async () => { await fixtures.cleanup(); });

const scenarios = [
  { seller: 'new', payout: 300, method: 'Cash' },
  { seller: 'existing', payout: 300, method: 'Cash' },
  { seller: 'new', payout: 750, method: 'Check' },
  { seller: 'existing', payout: 750, method: 'Check' },
  { seller: 'new', payout: 500, method: 'Check' },
  { seller: 'existing', payout: 750, method: 'Mixed' },
] as const;

for (const scenario of scenarios) {
  test(`${scenario.seller} seller: $${scenario.payout} ${scenario.method.toLowerCase()} through pickup`, async ({ page, browser }) => {
    const viewport = { width: scenario.method === 'Mixed' ? 768 : scenario.seller === 'existing' ? 390 : 1440, height: 1100 };
    await page.setViewportSize(viewport);
    let phone: string;
    do { phone = `202555${String(randomInt(0, 10000)).padStart(4, '0')}`; }
    while (fixtures.phones.includes(phone) || (await fixtures.rows('loot_customers', `phone=eq.${phone}&select=id`)).length);
    fixtures.phones.push(phone);
    const name = `E2E ${fixtures.runId} ${scenario.seller} ${scenario.method} ${scenario.payout}`;
    let existingId: string | undefined;
    if (scenario.seller === 'existing') existingId = (await fixtures.seedCustomer(name, phone)).id;

    await localOnly(page.context());
    await login(page, intake);
    await test.step('Employee submits the new or existing seller intake', async () => {
      await page.goto('/loot-tracker/NewBuyEntry');
      if (scenario.seller === 'new') {
        await page.getByRole('button', { name: 'New seller', exact: true }).click();
        await page.getByLabel('Customer name', { exact: false }).fill(name);
        await page.getByLabel('Customer phone number', { exact: false }).fill(phone);
      } else {
        await page.getByRole('button', { name: 'Existing seller', exact: true }).click();
        await page.getByLabel('Phone number', { exact: true }).fill(phone);
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await expect(page.getByText(`Found ${name}. Confirm the buy details below.`)).toBeVisible();
        await expect(page.getByLabel('Customer name', { exact: false })).toHaveValue(name);
      }
      await page.getByRole('combobox', { name: /Buy Type/ }).click();
      await page.getByRole('option', { name: `${game} - Singles`, exact: true }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByLabel('Number of items', { exact: true })).toHaveCount(0);
      await page.getByLabel('Container', { exact: true }).fill('E2E card box');
      await page.getByRole('textbox', { name: /notes/i }).fill('Automated lifecycle test');
      await page.getByRole('button', { name: 'Submit customer details', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Confirm intake and queue', exact: true })).toBeDisabled();
      const png = await page.evaluate(() => {
        const canvas=document.createElement('canvas');canvas.width=320;canvas.height=200;
        const context=canvas.getContext('2d')!;context.fillStyle='#ffffff';context.fillRect(0,0,320,200);context.fillStyle='#00072a';context.font='20px Arial';context.fillText('E2E test cards',30,80);
        return canvas.toDataURL('image/png').split(',')[1];
      });
      await page.locator('input[type=file][multiple]').setInputFiles({name:'test-cards.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      await expect(page.getByAltText('Buy photo 1', {exact:true})).toBeVisible();
      await page.getByLabel('I verified the customer details and received the cards.', {exact:true}).check();
      await page.getByRole('button', { name: 'Confirm intake and queue', exact: true }).click();
      await expect(page.getByText('Buy entry saved', { exact: true })).toBeVisible();
    });

    const buy = await fixtures.buy(phone);
    if (existingId) expect(buy.customer_id).toBe(existingId);
    expect(buy.number_of_items).toBeNull();
    expect(buy.container).toBe('E2E card box');
    expect(buy.is_in_progress).toBe(false);
    expect(buy.pricing_completed_at).toBeNull();

    expect(await fixtures.rows('loot_buy_photos',`transaction_id=eq.${buy.id}&select=id`)).toHaveLength(1);
    const supervisorContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5174', viewport });
    try {
      await localOnly(supervisorContext);
      const work = await supervisorContext.newPage();
      await login(work, supervisor);
      await test.step('Card supervisor starts and completes pricing', async () => {
        await work.goto('/loot-tracker/BuyLog/NotStarted');
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        await work.getByRole('button', { name: `Start Buy for ${name}`, exact: true }).click();
        await expect(work.getByRole('heading', { name: 'Buy in Progress', exact: true })).toBeVisible();
        await expect.poll(()=>work.getByAltText('Buy photo 1',{exact:true}).evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBe(120);
        await work.getByRole('button',{name:'Inspect buy photo 1',exact:true}).click();
        await expect.poll(()=>work.getByAltText('Buy photo inspection').evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBe(320);
        await work.getByRole('button',{name:'Close photo',exact:true}).click();
        await expect(work.getByRole('button',{name:'Enable saved card calculator',exact:true})).toHaveCount(0);
        await work.getByLabel('Singles market value',{exact:true}).fill('1500');
        await work.getByLabel('Bulk market value',{exact:true}).fill('3');
        await work.getByLabel('Singles cash offer', { exact: true }).fill(String(scenario.payout-1.5));
        await work.getByLabel('Bulk cash offer',{exact:true}).fill('1.50');
        await work.getByRole('button',{name:'Save Progress',exact:true}).click();
        await work.getByRole('button',{name:'Confirm and Save',exact:true}).click();
        await expect(work.getByRole('heading',{name:'Buy in Progress',exact:true})).not.toBeVisible();
        await work.goto('/loot-tracker/BuyLog/InProgress');
        await work.getByLabel('Search name or phone',{exact:true}).fill(phone);
        await work.getByRole('button',{name:`Work on buy from ${name}`,exact:true}).click();
        await expect(work.getByLabel('Singles market value',{exact:true})).toHaveValue(/^1500(?:\.0+)?$/);
        await expect(work.getByLabel('Bulk market value',{exact:true})).toHaveValue(/^3(?:\.0+)?$/);
        await work.getByRole('button', { name: 'Pricing Complete - Ready for Cash', exact: true }).click();
        await expect(work.getByRole('dialog', { name: 'Complete pricing and send to cash?' })).toBeVisible();
        await work.getByRole('button', { name: 'Complete Pricing', exact: true }).click();
        await work.getByRole('button',{name:'Return to queue',exact:true}).click();
        await expect.poll(async () => (await fixtures.buy(phone)).pricing_completed_at).not.toBeNull();
        expect(Number((await fixtures.buy(phone)).total_cash_offer)).toBe(scenario.payout);
        expect((await fixtures.buy(phone)).cash_ready).toBe(false);
      });

      await test.step('Prepare the cash, check, or mixed payment', async () => {
        await work.goto('/loot-tracker/BuyLog/NeedsPayment');
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        await work.getByRole('article', { name: `Buy from ${name}`, exact: true }).getByRole('button', { name: 'Add Cash', exact: true }).click();
        const payment = work.getByRole('dialog', { name: `Prepare payment: ${name}`, exact: true });
        const defaultMethod = scenario.payout >= 500 ? 'Check' : 'Cash';
        await expect(payment.getByRole('tab', { name: defaultMethod, exact: true })).toHaveAttribute('aria-selected', 'true');
        if (scenario.method === 'Cash') {
          await payment.getByLabel('Cash amount', { exact: true }).fill(String(scenario.payout + 0.75));
          await expect(payment.getByText(`Adjusted payout: $${(scenario.payout + 0.75).toFixed(2)}`, { exact: true })).toBeVisible();
          await payment.getByRole('button', { name: 'Round down', exact: true }).click();
          await expect(payment.getByLabel('Cash amount', { exact: true })).toHaveValue(`${scenario.payout}.00`);
          await payment.getByLabel('Cash amount', { exact: true }).fill(String(scenario.payout - 0.25));
          await payment.getByRole('button', { name: 'Round up', exact: true }).click();
          await expect(payment.getByLabel('Cash amount', { exact: true })).toHaveValue(`${scenario.payout}.00`);
          await expect(work.getByRole('dialog', { name: 'Adjust cash payout', exact: true })).toHaveCount(0);
        }
        if (scenario.method === 'Mixed') {
          await payment.getByRole('tab', { name: 'Mixed', exact: true }).click();
          await payment.getByLabel('Check amount', { exact: true }).fill('500.00');
          await payment.getByLabel('Cash amount', { exact: true }).fill('250');
          await expect(payment.getByLabel('Check amount', { exact: true })).toHaveValue(/^500(?:\.0+)?$/);
        }
        if (scenario.method !== 'Cash') await payment.getByLabel('Check number', { exact: true }).fill(`E2E-${buy.id}`);
        await payment.getByRole('button', { name: scenario.method === 'Check' ? 'Save prepared payment' : 'Pull cash and save payment', exact: true }).click();
        await expect(payment).not.toBeVisible();
        await expect.poll(async () => (await fixtures.buy(phone)).cash_ready).toBe(true);
      });

      const expectedCash = scenario.method === 'Cash' ? scenario.payout : scenario.method === 'Mixed' ? 250 : 0;
      const cashBefore = await fixtures.rows<{ id: string; amount: number; buy_transaction_id: string }>('loot_safe_cash_entries', `buy_transaction_id=eq.${buy.id}&direction=eq.out&select=id,amount,buy_transaction_id`);
      expect(cashBefore).toHaveLength(expectedCash ? 1 : 0);
      expect(cashBefore.reduce((sum, entry) => sum + Number(entry.amount), 0)).toBe(expectedCash);
      const checksBefore = await fixtures.rows<{ id: string; amount: number; status: string }>('loot_check_entries', `buy_transaction_id=eq.${buy.id}&select=id,amount,status`);
      expect(checksBefore).toHaveLength(scenario.method === 'Cash' ? 0 : 1);
      if (checksBefore.length) { expect(Number(checksBefore[0].amount)).toBe(scenario.payout - expectedCash); expect(checksBefore[0].status).toBe('prepared'); }

      await test.step('Complete pickup without withdrawing or issuing payment twice', async () => {
        await work.goto('/loot-tracker/BuyLog/ReadyForPickup');
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        const card=work.getByRole('article',{name:`Buy from ${name}`,exact:true});
        await card.getByRole('button',{name:'Mark contacted',exact:true}).click();
        await work.getByLabel(scenario.seller==='existing'?'Left a message':'Customer answered',{exact:true}).check();
        await work.getByRole('button',{name:'Confirm contact',exact:true}).click();
        await expect.poll(async()=>(await fixtures.buy(phone)).contact_status).toBe('contacted_awaiting_pickup');
        await work.getByRole('button', { name: `Open buy from ${name}`, exact: true }).click();
        await work.getByRole('button', { name: 'Complete Pickup', exact: true }).click();
        const pickup = work.getByRole('dialog', { name: `Complete pickup: ${name}`, exact: true });
        if (scenario.method === 'Cash') {
          await pickup.getByLabel('Cash amount', { exact: true }).fill(String(scenario.payout - 0.25));
          await pickup.getByRole('button', { name: 'Round down', exact: true }).click();
          await expect(pickup.getByRole('button', { name: 'Confirm payment and complete', exact: true })).toBeDisabled();
          await pickup.getByRole('checkbox', { name: 'I returned $1.00 from the buy bag to the safe.', exact: true }).check();
          await work.screenshot({ path: `../work/payout-adjustment-${scenario.seller}.png` });
          await expect(pickup.getByLabel('Cash amount', { exact: true })).toHaveValue(`${scenario.payout - 1}.00`);
        }
        const finish = pickup.getByRole('button', { name: 'Confirm payment and complete', exact: true });
        await expect(finish).toBeDisabled();
        await pickup.getByRole('checkbox', { name: /The customer accepted/ }).check();
        await finish.click();
        await expect.poll(async () => (await fixtures.buy(phone)).contact_status).toBe('picked_up');
        if (scenario.method === 'Cash') {
          expect(Number((await fixtures.buy(phone)).total_cash_offer)).toBe(scenario.payout - 1);
          const returns = await fixtures.rows<{ amount: number }>('loot_safe_cash_entries', `buy_transaction_id=eq.${buy.id}&direction=eq.in&select=amount`);
          expect(returns).toHaveLength(1);
          expect(Number(returns[0].amount)).toBe(1);
        }
        const cashAfter = await fixtures.rows<{ id: string }>('loot_safe_cash_entries', `buy_transaction_id=eq.${buy.id}&direction=eq.out&select=id`);
        expect(cashAfter.map((entry) => entry.id)).toEqual(cashBefore.map((entry) => entry.id));
        const checksAfter = await fixtures.rows<{ id: string; status: string }>('loot_check_entries', `buy_transaction_id=eq.${buy.id}&select=id,status`);
        expect(checksAfter.map((entry) => entry.id)).toEqual(checksBefore.map((entry) => entry.id));
        for (const check of checksAfter) expect(check.status).toBe('collected');
        const staff = await fixtures.rows<{ staff_id: string; role: string }>('loot_buy_transaction_staff', `transaction_id=eq.${buy.id}&select=staff_id,role`);
        expect(staff).toEqual(expect.arrayContaining([
          expect.objectContaining({ staff_id: intake.staffId, role: 'accepted_by' }),
          expect.objectContaining({ staff_id: supervisor.staffId, role: 'priced_by' }),
          expect.objectContaining({ staff_id: supervisor.staffId, role: 'purchaser' }),
        ]));
        const events = await fixtures.rows<{ actor_user_id: string }>('loot_activity_events', `buy_transaction_id=eq.${buy.id}&action=eq.pickup_completed&select=actor_user_id`);
        expect(events).toEqual([{ actor_user_id: supervisor.id }]);
        await work.goto('/loot-tracker/CompletedBuys');
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        await expect(work.getByRole('article', { name: `Buy from ${name}`, exact: true })).toBeVisible();
      });
    } finally { await supervisorContext.close(); }
  });
}
