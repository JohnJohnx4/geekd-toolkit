import { randomInt } from 'node:crypto';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { LocalFixtures, type Actor } from './local-fixtures';

const fixtures = new LocalFixtures();
let intake: Actor;
let supervisor: Actor;
let game: string;

async function login(page: Page, actor: Actor, customer = false) {
  await page.goto('/');
  await page.getByRole('textbox', { name: /^Email/ }).fill(actor.email);
  await page.getByLabel(/^Password/).fill(actor.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(customer ? /\/loot-tracker\/customer\/?$/ : /\/loot-tracker\/?$/);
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
  const games = await fixtures.rows<{ name: string }>('loot_buy_categories', 'is_active=eq.true&is_buying=eq.true&slug=neq.sealed-product&select=name&order=sort_order,id&limit=1');
  if (!games.length) throw new Error('Enable at least one buying TCG in local Admin Controls before running this suite.');
  game = games[0].name;
});

test.afterAll(async () => { await fixtures.cleanup(); });

test('mobile register wizard keeps touch counts and review controls usable', async ({browser})=>{
  const actor = await fixtures.actor('manager');
  const page = await browser.newPage({baseURL:'http://127.0.0.1:5174',viewport:{width:360,height:760},hasTouch:true,isMobile:true});
  try {
    await localOnly(page.context());
    await page.route('**/rpc/register_cash_workspace',route=>route.fulfill({json:{
      day:'2026-07-07',previous_close:null,sessions:[],pending:[],can_deposit:true,
    }}));
    await login(page,actor);
    await page.goto('/cash-calculator');
    await page.getByRole('tab',{name:'Closing'}).tap();
    const plus=page.getByRole('button',{name:'Add $100.00',exact:true});
    await plus.tap();
    const bounds=await plus.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('textbox',{name:'$100.00',exact:true})).toHaveValue('1');
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth',360);
    await expect(page.getByRole('button',{name:'Next till'})).toBeInViewport();
    await page.screenshot({path:test.info().outputPath('mobile-register-count.png')});
    await page.reload();
    await page.getByRole('tab',{name:'Closing'}).tap();
    await expect(page.getByRole('textbox',{name:'$100.00',exact:true})).toHaveValue('1');
    const hundreds=page.getByRole('textbox',{name:'$100.00',exact:true});
    await hundreds.fill('4');
    await page.getByRole('button',{name:'Next till'}).tap();
    await expect(page.getByRole('heading',{name:'Front Right Register'})).toBeVisible();
    await hundreds.fill('4');
    await page.getByRole('button',{name:'Next till'}).tap();
    await hundreds.fill('4');
    await page.getByRole('button',{name:'Count safe rolls'}).tap();
    await page.getByRole('button',{name:'Confirm no rolls in safe'}).tap();
    await page.getByRole('button',{name:'Review counts'}).tap();
    await expect(page.getByRole('heading',{name:'Review Safe Deposit'})).toBeVisible();
    await expect(page.getByText('Keep in till',{exact:true})).toHaveCount(3);
    await expect(page.getByText('Total Safe Deposit',{exact:true}).locator('..')).toContainText('$300.00');
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth',360);
    await page.screenshot({path:test.info().outputPath('mobile-safe-deposit-review.png'),fullPage:true});
  } finally { await page.close(); }
});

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
        await work.getByRole('button',{name:'Cards',exact:true}).click();
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        await work.getByRole('button', { name: `Start Buy for ${name}`, exact: true }).click();
        await expect(work.getByRole('heading', { name: 'Buy in Progress', exact: true })).toBeVisible();
        await expect.poll(()=>work.getByAltText('Buy photo 1',{exact:true}).evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBe(120);
        await work.getByRole('button',{name:'Inspect buy photo 1',exact:true}).click();
        await expect.poll(()=>work.getByAltText('Buy photo inspection').evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBe(320);
        await work.getByRole('button',{name:'Close photo',exact:true}).click();
        await expect(work.getByRole('button',{name:'Enable saved card calculator',exact:true})).toHaveCount(0);
        await work.getByLabel('Singles market value',{exact:true}).fill('1500');
        await work.getByLabel('Highest individual card price').fill('499.99');
        await work.getByLabel('Bulk market value',{exact:true}).fill('3');
        await work.getByLabel('Singles cash offer', { exact: true }).fill(String(scenario.payout-1.5));
        await work.getByLabel('Bulk card count').fill('10');
        await work.getByLabel('Bulk price per card').fill('0.10');
        await work.getByRole('button',{name:'Add bulk lot'}).click();
        const secondLot = work.getByRole('group',{name:'Bulk lot 2'});
        await secondLot.getByLabel('Bulk card count').fill('10');
        await secondLot.getByLabel('Bulk price per card').fill('0.05');
        await expect(work.getByLabel('Bulk cash offer')).toHaveValue('1.50');
        await work.getByRole('button',{name:'Save Progress',exact:true}).click();
        await work.getByRole('button',{name:'Confirm and Save',exact:true}).click();
        await expect.poll(async()=>Number((await fixtures.buy(phone)).appraised_value)).toBe(1500);
        await expect(work.getByRole('heading',{name:'Buy in Progress',exact:true})).not.toBeVisible();
        await work.goto('/loot-tracker/BuyLog/InProgress');
        await work.getByRole('button',{name:'Cards',exact:true}).click();
        await work.getByLabel('Search name or phone',{exact:true}).fill(phone);
        await work.getByRole('button',{name:`Work on buy from ${name}`,exact:true}).click();
        await expect(work.getByLabel('Singles market value',{exact:true})).toHaveValue(/^1500(?:\.0+)?$/);
        await expect(work.getByLabel('Bulk market value',{exact:true})).toHaveValue(/^3(?:\.0+)?$/);
        await expect(secondLot.getByLabel('Bulk price per card')).toHaveValue('0.05');
        await expect(work.getByLabel('Bulk cash offer')).toHaveValue(/^1\.50?$/);
        await work.getByRole('button', { name: 'Finish pricing', exact: true }).click();
        await expect(work.getByRole('dialog', { name: 'Finish pricing?' })).toBeVisible();
        await work.getByRole('button', { name: 'Send to payment queue', exact: true }).click();
        await expect(work.getByRole('dialog', { name: 'Finish pricing?' })).toBeHidden();
        await expect.poll(async () => (await fixtures.buy(phone)).pricing_completed_at).not.toBeNull();
        expect(Number((await fixtures.buy(phone)).total_cash_offer)).toBe(scenario.payout);
        expect((await fixtures.buy(phone)).cash_ready).toBe(false);
      });

      await test.step('Prepare the cash, check, or mixed payment', async () => {
        await work.goto('/loot-tracker/BuyLog/NeedsPayment');
        await work.getByRole('button',{name:'Cards',exact:true}).click();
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
        await work.getByRole('button',{name:'Cards',exact:true}).click();
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        const card=work.getByRole('article',{name:`Buy from ${name}`,exact:true});
        await card.getByRole('button',{name:'Mark contacted',exact:true}).click();
        await work.getByLabel(scenario.seller==='existing'?'Left a message':'Customer answered',{exact:true}).check();
        await work.getByRole('button',{name:'Confirm contact',exact:true}).click();
        await expect.poll(async()=>(await fixtures.buy(phone)).contact_status).toBe('contacted_awaiting_pickup');
        await work.getByRole('button', { name: `Open buy from ${name}`, exact: true }).click();
        await work.getByRole('button', { name: 'Complete Pickup', exact: true }).click();
        const pickup = work.getByRole('dialog', { name: `Complete pickup: ${name}`, exact: true });
        if (scenario.method === 'Cash' && scenario.seller === 'new') {
          await pickup.getByLabel('Cash amount', { exact: true }).fill(String(scenario.payout - 0.25));
          await pickup.getByRole('button', { name: 'Round down', exact: true }).click();
          await expect(pickup.getByRole('button', { name: 'Confirm payment and complete', exact: true })).toBeDisabled();
          await pickup.getByRole('checkbox', { name: 'I returned $1.00 from the buy bag to the safe.', exact: true }).check();
          await work.screenshot({ path: test.info().outputPath('payout-adjustment.png') });
          await expect(pickup.getByLabel('Cash amount', { exact: true })).toHaveValue(`${scenario.payout - 1}.00`);
        }
        const increasedCash = scenario.method === 'Cash' && scenario.seller === 'existing';
        if (increasedCash) {
          await pickup.getByLabel('Cash amount', { exact: true }).fill(String(scenario.payout + 25));
          await expect(pickup.getByText('Confirming pickup will withdraw an additional $25.00 from the safe and create a new cash log entry linked to this buy. Existing cash log entries will be kept.', { exact: true })).toBeVisible();
        }
        const finish = pickup.getByRole('button', { name: 'Confirm payment and complete', exact: true });
        await expect(finish).toBeDisabled();
        await pickup.getByRole('checkbox', { name: /The customer accepted/ }).check();
        await finish.click();
        await expect.poll(async () => (await fixtures.buy(phone)).contact_status).toBe('picked_up');
        if (scenario.method === 'Cash' && scenario.seller === 'new') {
          expect(Number((await fixtures.buy(phone)).total_cash_offer)).toBe(scenario.payout - 1);
          const returns = await fixtures.rows<{ amount: number }>('loot_safe_cash_entries', `buy_transaction_id=eq.${buy.id}&direction=eq.in&select=amount`);
          expect(returns).toHaveLength(1);
          expect(Number(returns[0].amount)).toBe(1);
        }
        const cashAfter = await fixtures.rows<{ id: string; amount: number }>('loot_safe_cash_entries', `buy_transaction_id=eq.${buy.id}&direction=eq.out&select=id,amount`);
        if (increasedCash) {
          expect(Number((await fixtures.buy(phone)).total_cash_offer)).toBe(scenario.payout + 25);
          expect(cashAfter).toHaveLength(2);
          expect(cashAfter.map((entry) => entry.id)).toEqual(expect.arrayContaining(cashBefore.map((entry) => entry.id)));
          expect(cashAfter.filter((entry) => !cashBefore.some((original) => original.id === entry.id)).map((entry) => Number(entry.amount))).toEqual([25]);
        } else expect(cashAfter.map((entry) => entry.id)).toEqual(cashBefore.map((entry) => entry.id));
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
        await work.getByRole('button',{name:'Cards',exact:true}).click();
        await work.getByLabel('Search name or phone', { exact: true }).fill(phone);
        await expect(work.getByRole('article', { name: `Buy from ${name}`, exact: true })).toBeVisible();
        if (scenario.method === 'Cash') {
          await work.getByRole('button', { name: `Open buy from ${name}`, exact: true }).click();
          const allEntries = await fixtures.rows<{ id: string }>('loot_safe_cash_entries', `buy_transaction_id=eq.${buy.id}&select=id`);
          for (const entry of allEntries) await expect(work.getByRole('button', { name: `Open cash log entry ${entry.id}`, exact: true })).toBeVisible();
          const selected = increasedCash ? cashAfter.find((entry) => Number(entry.amount) === 25)! : cashAfter[0];
          await work.getByRole('button', { name: `Open cash log entry ${selected.id}`, exact: true }).click();
          await expect(work).toHaveURL(new RegExp(`/SafeCashLog/Buy/${buy.id}/Entry/${selected.id}$`));
          await expect(work.getByText(`-$${Number(selected.amount).toFixed(2)}`,{exact:true})).toBeVisible();
        }
      });
    } finally { await supervisorContext.close(); }
  });
}

test('paired tablet to supervisor to manager: flagged card and high payout', async ({ page, browser }) => {
  test.setTimeout(180000);
  const tablet = await browser.newPage({baseURL:'http://127.0.0.1:5174', viewport:{width:768,height:1024}, hasTouch:true});
  const manager = await browser.newPage({baseURL:'http://127.0.0.1:5174', viewport:{width:1280,height:900}});
  try {
    for (const client of [page,tablet,manager]) await localOnly(client.context());
    await login(page,supervisor);
    await page.goto('/loot-tracker/NewBuyEntry');
    await page.getByRole('button',{name:'Pair tablet'}).click();
    const code = await page.getByLabel('Pairing code').innerText();
    await tablet.goto('/sell');
    await tablet.getByLabel('Pairing code').fill(code);
    await tablet.getByRole('button',{name:'Connect tablet'}).click();
    await expect(tablet.getByRole('navigation')).toHaveCount(0);
    await page.getByRole('button',{name:'Done'}).click();
    await login(manager,await fixtures.actor('manager'));
    for (const flagged of [true,false]) {
      const payout = flagged ? 300 : 1000;
      let phone: string;
      do { phone = '202555'+String(randomInt(0,10000)).padStart(4,'0'); }
      while (fixtures.phones.includes(phone) || (await fixtures.rows('loot_customers','phone=eq.'+phone+'&select=id')).length);
      fixtures.phones.push(phone);
      const name = 'E2E '+fixtures.runId+' tablet '+payout;
      if(flagged) await fixtures.seedCustomer(name,phone);
      if(!flagged) await tablet.setViewportSize({width:390,height:844});
      await expect(tablet.getByLabel('First name')).toHaveCount(0);
      await expect(tablet.getByLabel('Last name')).toHaveCount(0);
      await expect(tablet.getByLabel('Phone number')).toHaveValue('');
      await tablet.getByLabel('Phone number').fill(phone);
      await tablet.getByRole('button',{name:'Continue'}).click();
      const cooldown = tablet.getByText('Please wait a moment and try again.');
      await expect(cooldown.or(tablet.getByRole('button',{name:'Use a different number'}))).toBeVisible();
      if (await cooldown.isVisible()) {
        await expect(async () => {
          await tablet.getByRole('button',{name:'Continue'}).click({timeout:1000});
          await expect(tablet.getByRole('button',{name:'Use a different number'})).toBeVisible({timeout:1200});
        }).toPass({timeout:8000,intervals:[1000]});
      }
      if (flagged) {
        await expect(tablet.getByText('E2E 3.')).toBeVisible();
        await expect(tablet.getByText(name)).toHaveCount(0);
        await tablet.getByRole('button',{name:'Yes, continue'}).click();
      } else {
        await tablet.getByLabel('First name').fill('E2E');
        await expect(tablet.getByRole('button',{name:'Continue'})).toBeDisabled();
        await tablet.getByLabel('Last name').fill(fixtures.runId+' tablet '+payout);
        await tablet.getByRole('button',{name:'Continue'}).click();
      }
      await tablet.getByRole('button',{name:game+' Singles',exact:true}).click();
      await tablet.getByRole('button',{name:game+' Sealed',exact:true}).click();
      await expect(tablet.getByRole('button',{name:game+' Singles',exact:true})).toHaveAttribute('aria-pressed','true');
      await expect(tablet.locator('body')).toHaveJSProperty('scrollWidth',flagged?768:390);
      await tablet.screenshot({path:test.info().outputPath('games-'+payout+'.png')});
      await tablet.getByRole('button',{name:'Review details'}).click();
      await expect(async () => {
        await tablet.getByRole('button',{name:'Send to staff'}).click({timeout:1500});
        await expect(tablet.getByText('Your details are in')).toBeVisible({timeout:1500});
      }).toPass({timeout:10000,intervals:[1000]});
      await expect(tablet.getByText('Your details are in')).toBeVisible();
      await expect(tablet.getByText(name)).toHaveCount(0);
      await tablet.getByRole('button',{name:'Next customer'}).click();
      const checkOpenRequest = async () => {
        await tablet.getByLabel('Phone number').fill(phone);
        await expect(async () => {
          await tablet.getByRole('button',{name:'Continue'}).click({timeout:1000});
          await expect(tablet.getByText(/waiting for staff review/)).toBeVisible({timeout:1200});
        }).toPass({timeout:8000,intervals:[1000]});
        await expect(tablet.getByText('E2E 3.')).toHaveCount(0);
        await expect(tablet.getByRole('button',{name:'Continue'})).toHaveCount(0);
        await tablet.getByRole('button',{name:'Use a different number'}).click();
      };
      await checkOpenRequest();
      await page.goto('/loot-tracker/OnTheSpot');
      await expect(page).toHaveURL(/\/loot-tracker\/NewBuyEntry$/);
      const inbox = page.getByRole('region',{name:'Tablet submissions'});
      const submission=inbox.getByText(name,{exact:true}).locator('../..');
      await submission.getByRole('button',{name:'Review intake'}).click();
      await expect(page.getByRole('dialog').getByText(flagged?'Returning seller':'New seller')).toBeVisible();
      await page.getByLabel('Number of items').fill('8');
      await page.getByLabel('I verified the customer details and received the cards.').check();
      await page.getByRole('button',{name:'Price now'}).click();
      await expect(page.getByRole('heading',{name:'Buy in Progress',exact:true})).toBeVisible();
      const buy = await fixtures.buy(phone);
      expect(buy.number_of_items).toBe(8);
      expect(buy.is_in_progress).toBe(true);
      // Staff acceptance frees the tablet slot before pricing is finished.
      await tablet.getByLabel('Phone number').fill(phone);
      await expect(async () => {
        await tablet.getByRole('button',{name:'Continue'}).click({timeout:1000});
        await expect(tablet.getByText(flagged?'E2E 3.':'E2E 1.')).toBeVisible({timeout:1200});
      }).toPass({timeout:8000,intervals:[1000]});
      await tablet.getByRole('button',{name:'Use a different number'}).click();
      await page.getByLabel('Singles market value',{exact:true}).fill(flagged?'500':'1666.67');
      await expect(page.getByLabel('Singles cash offer',{exact:true})).toHaveValue(payout+'.00');
      if (flagged) {
        await page.getByRole('button',{name:'Finish pricing'}).click();
        await expect(page.getByText('Enter the highest individual card price.')).toBeVisible();
      }
      await page.getByLabel('Highest individual card price').fill(flagged?'500':'499.99');
      await page.screenshot({path:test.info().outputPath('pricing-'+payout+'.png')});
      await page.getByRole('button',{name:'Finish pricing'}).click();
      await page.getByRole('button',{name:'Not yet',exact:true}).click();
      await page.getByRole('button',{name:'Finish pricing'}).click();
      await page.getByRole('button',{name:'Yes, I checked'}).click();
      await page.getByRole('button',{name:'Prepare payment now',exact:true}).click();
      const payment=page.getByRole('dialog',{name:'Prepare payment: '+name,exact:true});
      await expect(payment.getByText('A manager must approve this payout before payment.')).toBeVisible();
      await expect(payment.getByRole('button',{name:/^Approve/})).toHaveCount(0);
      const save=payment.getByRole('button',{name:flagged?'Pull cash and save payment':'Save prepared payment'});
      if(!flagged) await payment.getByLabel('Check number',{exact:true}).fill('E2E-'+buy.id);
      await expect(save).toBeDisabled();
      await manager.reload();
      const reviewRow=manager.getByText(name,{exact:true}).locator('../..');
      await reviewRow.getByRole('button',{name:'Review payout'}).click();
      if(flagged) await expect(manager.getByRole('dialog').getByText(/Highest card: .*500/)).toBeVisible();
      await manager.getByRole('button',{name:/^Approve \$/}).click();
      await expect(manager.getByText(/Approved \$/)).toBeVisible();
      await payment.getByRole('button',{name:'Refresh'}).click();
      await expect(save).toBeEnabled();
      await save.click();
      await expect(payment).toBeHidden();
      await expect.poll(async()=>(await fixtures.buy(phone)).cash_ready).toBe(true);
      await expect(fixtures.rows('loot_buy_authorizations','buy_transaction_id=eq.'+buy.id+'&select=id')).resolves.toHaveLength(1);
      if(flagged){
        await page.getByRole('button',{name:'Yes, continue to pickup'}).click();
        const pickup=page.getByRole('dialog',{name:'Complete pickup: '+name,exact:true});
        await pickup.getByRole('checkbox',{name:/The customer accepted/}).check();
        await pickup.getByRole('button',{name:'Confirm payment and complete'}).click();
        await expect(pickup).toBeHidden();
        await expect.poll(async()=>(await fixtures.buy(phone)).contact_status).toBe('picked_up');
        await tablet.getByLabel('Phone number').fill(phone);
        await tablet.getByRole('button',{name:'Continue'}).click();
        await expect(tablet.getByText('E2E 3.')).toBeVisible();
        await tablet.getByRole('button',{name:'Use a different number'}).click();
        expect(await fixtures.rows('loot_buy_contact_attempts','buy_transaction_id=eq.'+buy.id+'&select=outcome')).toEqual([{outcome:'in_person'}]);
      } else {
        await page.getByRole('button',{name:'Contact later'}).click();
        expect((await fixtures.buy(phone)).contact_status).toBe('not_contacted');
      }
    }
    await manager.reload();
    await expect(manager.getByText('No payouts waiting for approval.')).toBeVisible();
    await manager.screenshot({path:test.info().outputPath('dashboard.png')});
  } finally {
    await tablet.close();await manager.close();
  }
});

test('guest login stays out of employee views',async({page})=>{
  await localOnly(page.context());
  await login(page,await fixtures.actor('guest'),true);
  await expect(page.getByText('Your buys',{exact:true})).toBeVisible();
  await page.goto('/loot-tracker/NewBuyEntry');
  await expect(page.getByText('Employee access required')).toBeVisible();
  await expect(page.getByText('Tablet inbox')).toHaveCount(0);
});
