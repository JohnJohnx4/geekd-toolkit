import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test';
import { loadEnv } from 'vite';
import { LocalFixtures, type Actor } from './local-fixtures';

const fixtures = new LocalFixtures();
const env = {...loadEnv('development',process.cwd(),''),...process.env};
const origin = new URL(env.VITE_SUPABASE_URL!).origin;
const baseURL = 'http://127.0.0.1:5174';
const largeCount = 260;
let manager: Actor;
let category: {id:string;name:string};
let primary: {name:string;phone:string;id:string};
let secondary: {name:string;phone:string;id:string};

test.beforeAll(async()=>{
  await fixtures.setup();
  process.stdout.write('Temporary stress fixture run: '+fixtures.runId+'\n');
  manager=await fixtures.actor('manager');
  [category]=await fixtures.rows('loot_buy_categories','is_active=eq.true&is_buying=eq.true&slug=neq.sealed-product&select=id,name&order=sort_order,id&limit=1');
  if (!category) throw new Error('Enable a buying category before running the stress suite.');
  async function seed(label:string,count:number) {
    const phone=await fixtures.unusedPhone();
    const name='E2E '+fixtures.runId+' '+label;
    const {id}=await fixtures.seedCustomer(name,phone);
    await fixtures.seedBuyHistory(id,category,count);
    return {name,phone,id};
  }
  primary=await seed('Load A',largeCount);
  secondary=await seed('Load B',80);
});
test.afterAll(async()=>{await fixtures.cleanup();});

async function staffApi() {
  const key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error('Local publishable key is required.');
  const login=await request.newContext({baseURL:origin,extraHTTPHeaders:{apikey:key},timeout:10000,maxRedirects:0});
  try {
    const response=await login.post('/auth/v1/token?grant_type=password',{data:{email:manager.email,password:manager.password}});
    if (!response.ok()) throw new Error('Test sign-in failed ('+response.status()+').');
    const {access_token}=await response.json() as {access_token:string};
    return request.newContext({baseURL:origin,extraHTTPHeaders:{apikey:key,Authorization:'Bearer '+access_token},timeout:10000,maxRedirects:0});
  } finally { await login.dispose(); }
}

function report(label:string, durations:number[]) {
  const sorted=[...durations].sort((a,b)=>a-b);
  const at=(p:number)=>Math.round(sorted[Math.ceil(sorted.length*p)-1]);
  process.stdout.write(label+': n='+sorted.length+', p50='+at(.5)+'ms, p95='+at(.95)+'ms, max='+at(1)+'ms\n');
}

test('server handles a bounded mixed read load and one retried intake',async()=>{
  const api=await staffApi();
  try {
    const calls = [
      {label:'Dashboard', run:(c:APIRequestContext)=>c.post('/rest/v1/rpc/buy_desk',{data:{p_days:7}}),check:(body:unknown)=>expect(body).toHaveProperty('queue')},
      {label:'Filtered history page',run:(c:APIRequestContext)=>c.post('/rest/v1/rpc/buy_history_page',{data:{
        p_filters:{search:primary.phone},p_pages:{needs_pricing:{offset:0,sort:'newest'}},
      }}),check:(body:unknown)=>{
        expect(body).toHaveProperty('counts.needs_pricing',largeCount);
        expect((body as {groups:{needs_pricing:unknown[]}}).groups.needs_pricing).toHaveLength(50);
      }},
      {label:'Safe history',run:(c:APIRequestContext)=>c.post('/rest/v1/rpc/safe_history',{data:{p_counts:false,p_start:null,p_end:null,p_source:'buy',p_kind:null,p_page:0}}),check:(body:unknown)=>expect(body).toHaveProperty('rows')},
    ];
    const timings=calls.map(()=>[] as number[]);
    const failures:string[]=[];
    // Six concurrent clients, twenty-four operations each. Never accept an arbitrary target.
    await Promise.all(Array.from({length:6},async(_,worker)=>{
      for(let index=0;index<24;index++){
        const slot=(index+worker)%calls.length;
        const call=calls[slot];
        const started=performance.now();
        try {
          const response=await call.run(api);
          try {
            if(!response.ok()) throw new Error('HTTP '+response.status());
            call.check(await response.json());
            timings[slot].push(performance.now()-started);
          } finally { await response.dispose(); }
        } catch (error) {
          // Preserve only the operation and error category, not request or response data.
          const message=error instanceof Error && /^HTTP \d+$/.test(error.message) ? error.message : 'request or response check failed';
          failures.push(call.label+': '+message);
        }
      }
    }));
    for(const [index,call] of calls.entries()) if(timings[index].length) report(call.label,timings[index]);
    expect(failures).toEqual([]);

    const requestId=randomUUID();
    const payload={p_request_id:requestId,p_entry:{
      customer_name:primary.name,customer_phone:primary.phone,buy_type:category.name+' - Singles',
      buy_items:[{category_id:category.id,format:'singles'}],start_now:false,
    }};
    const attempts=await Promise.all(Array.from({length:6},async()=>{
      const response=await api.post('/rest/v1/rpc/accept_counter_buy',{data:payload});
      try {
        expect(response.status()).toBe(200);
        return await response.json() as string;
      } finally { await response.dispose(); }
    }));
    expect(new Set(attempts).size).toBe(1);
    expect(await fixtures.rows('loot_buy_transactions','intake_request_id=eq.'+requestId+'&select=id')).toEqual([{id:attempts[0]}]);
    expect(await fixtures.rows('loot_safe_cash_entries','buy_transaction_id=eq.'+attempts[0]+'&select=id')).toEqual([]);
  } finally { await api.dispose(); }
});

async function exercises(page:Page) {
  await page.context().route('**/*',route=>{
    const host=new URL(route.request().url()).origin;
    return host===baseURL || host===origin ? route.continue() : route.abort();
  });
  await page.goto('/');
  await page.getByRole('textbox',{name:/^Email/}).fill(manager.email);
  await page.getByLabel(/^Password/).fill(manager.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Buy dashboard'})).toBeVisible();
  const listReads: string[]=[];
  page.on('request',request=>{
    const url=new URL(request.url());
    if(url.pathname==='/rest/v1/loot_buy_transaction_summary' && !url.searchParams.has('id')) listReads.push(url.pathname);
  });
  const start=performance.now();
  await page.goto('/loot-tracker/BuyLog');
  const search=page.getByLabel('Search name or phone',{exact:true});
  await search.fill(primary.phone);
  await expect(page.getByRole('row').filter({hasText:primary.name})).toHaveCount(50);
  const first50=performance.now()-start;
  await page.getByRole('button',{name:'Load more',exact:true}).click();
  await expect(page.getByRole('row').filter({hasText:primary.name})).toHaveCount(100);
  await search.fill(secondary.phone);
  await expect(page.getByRole('row').filter({hasText:primary.name})).toHaveCount(0);
  await expect(page.getByRole('row').filter({hasText:secondary.name}).first()).toBeVisible();
  await page.getByRole('button',{name:'Cards',exact:true}).click();
  await expect(page.getByRole('article',{name:'Buy from '+secondary.name}).first()).toBeVisible();
  expect(await page.locator('html').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(listReads).toEqual([]);
  return first50;
}

test('three browsers render and filter a large buy history concurrently', async({browser})=>{
  const pages:Page[]=[];
  try {
    for(const width of [1440,768,390]) pages.push(await browser.newPage({
      baseURL,viewport:{width,height:880},hasTouch:width<1000,serviceWorkers:'block',
    }));
    const exceptions:string[]=[];
    for(const page of pages) page.on('pageerror',()=>exceptions.push('Uncaught browser error'));
    const results=await Promise.allSettled(pages.map(exercises));
    const durations=results.flatMap(result=>result.status==='fulfilled' ? [result.value] : []);
    if (durations.length) report('Browser history to filtered first 50',durations);
    for(const result of results) if(result.status==='rejected') throw result.reason;
    expect(exceptions).toEqual([]);
  } finally { for(const page of pages) await page.close(); }
});
