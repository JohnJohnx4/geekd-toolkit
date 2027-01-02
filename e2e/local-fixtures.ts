import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { request, type APIRequestContext } from '@playwright/test';
import { loadEnv } from 'vite';

export type Actor = { id: string; staffId: string; email: string; password: string };
export type Buy = { id: string; customer_id: string; contact_status: string; customer_decision: string; cash_ready: boolean; is_in_progress: boolean; pricing_completed_at: string | null; appraised_value: number; total_cash_offer: number; number_of_items: number | null; container: string };

function sql(statement: string) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_geekd-toolkit', 'psql', '-U', 'postgres', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: statement, encoding: 'utf8' });
}

export class LocalFixtures {
  api!: APIRequestContext;
  actors: Actor[] = [];
  phones: string[] = [];
  runId = randomUUID();

  async setup() {
    const socket = execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
    const localSocket = /^(npipe:\/\/\/\/\.\/pipe\/docker(?:_engine|DesktopLinuxEngine)|unix:\/\/\/[^\s]+)$/i;
    if (!localSocket.test(socket) || (process.env.DOCKER_HOST && !localSocket.test(process.env.DOCKER_HOST)))
      throw new Error('Test fixtures require a local Docker socket.');
    const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
    const url = new URL(env.SUPABASE_URL || env.VITE_SUPABASE_URL || 'http://invalid');
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('Only local Supabase can be tested.');
    const key = env.SUPABASE_SECRET_KEY;
    if (!key) throw new Error('Local Supabase service credentials are required for disposable test fixtures.');
    this.api = await request.newContext({ baseURL: url.origin, extraHTTPHeaders: { apikey: key, Authorization: `Bearer ${key}` } });
  }

  async rows<T>(table: string, query: string): Promise<T[]> {
    const response = await this.api.get(`/rest/v1/${table}?${query}`);
    try {
      if (!response.ok()) throw new Error(`Fixture query failed (${response.status()}): ${table}`);
      return await response.json();
    } finally { await response.dispose(); }
  }

  async actor(role: 'staff' | 'lead' | 'card_supervisor' | 'manager' | 'owner' | 'guest'): Promise<Actor> {
    const email = `buy-e2e-${role}-${randomUUID()}@example.invalid`;
    const password = `E2e!${randomUUID()}`;
    const response = await this.api.post('/auth/v1/admin/users', { data: { email, password, email_confirm: true } });
    if (!response.ok()) throw new Error(`Test account creation failed (${response.status()}).`);
    const { id } = await response.json();
    if (!/^[\da-f-]{36}$/i.test(id)) throw new Error('Invalid fixture user ID.');
    const actor = { id, email, password, staffId: '' };
    this.actors.push(actor);
    sql(`begin;
      insert into public.reservation_profiles(id,display_name,contact,is_admin) values('${id}','E2E ${role}','${email}',false);
      insert into public.loot_staff_profiles(user_id,display_name,role,is_active) values('${id}','E2E ${role}','${role}',true);
      commit;`);
    const profiles = await this.rows<{ id: string }>('loot_staff_profiles', `user_id=eq.${id}&select=id`);
    actor.staffId = profiles[0].id;
    return actor;
  }

  async seedCustomer(name: string, phone: string) {
    const response = await this.api.post('/rest/v1/loot_customers', { headers: { Prefer: 'return=representation' }, data: { name, phone } });
    if (!response.ok()) throw new Error(`Existing seller fixture failed (${response.status()}).`);
    return (await response.json())[0] as { id: string };
  }

  async unusedPhone() {
    for (let attempt=0;attempt<40;attempt++) {
      const phone='202555'+String(randomInt(10000)).padStart(4,'0');
      if (!this.phones.includes(phone) && !(await this.rows('loot_customers', 'phone=eq.'+phone+'&select=id')).length) {
        this.phones.push(phone);
        return phone;
      }
    }
    throw new Error('Could not reserve a fixture phone.');
  }

  async seedBuyHistory(customerId:string, category:{id:string;name:string}, count:number) {
    if (!Number.isInteger(count) || count<1 || count>400) throw new Error('Fixture size must be between 1 and 400.');
    const response=await this.api.post('/rest/v1/loot_buy_transactions',{
      data:Array.from({length:count},()=>({
        customer_id:customerId,buy_type:category.name+' - Singles',
        buy_items:[{category_id:category.id,format:'singles'}],
      })),
    });
    if (!response.ok()) throw new Error('Buy history fixture failed ('+response.status()+').');
    await response.dispose();
  }

  async buy(phone: string) {
    const customers = await this.rows<{ id: string }>('loot_customers', `phone=eq.${phone}&select=id`);
    if (customers.length !== 1) throw new Error('Expected one customer for fixture phone.');
    const buys = await this.rows<Buy>('loot_buy_transactions', `customer_id=eq.${customers[0].id}&select=*`);
    if (buys.length !== 1) throw new Error('Expected one buy for fixture customer.');
    return buys[0];
  }

  async cleanup() {
    if (!this.api) return;
    // Only this run's randomized phones and disposable actor IDs are eligible for deletion.
    if (this.phones.some((phone) => !/^202555\d{4}$/.test(phone))) throw new Error('Unsafe fixture phone.');
    const phones = this.phones.map((phone) => `'${phone}'`).join(',') || "''";
    const actors = this.actors.map((actor) => `'${actor.id}'`).join(',') || 'null';
    const customerRows = await this.rows<{ id: string }>('loot_customers', `phone=in.(${this.phones.join(',') || 'none'})&name=like.E2E%20${this.runId}*&select=id`);
    const buyRows = customerRows.length ? await this.rows<{ id: string }>('loot_buy_transactions', `customer_id=in.(${customerRows.map(row=>row.id).join(',')})&select=id`) : [];
    const photos: {image_path:string;thumbnail_path:string}[] = [];
    for(let offset=0;offset<buyRows.length;offset+=80) {
      const ids=buyRows.slice(offset,offset+80).map(row=>row.id).join(',');
      photos.push(...await this.rows<typeof photos[number]>('loot_buy_photos',`transaction_id=in.(${ids})&select=image_path,thumbnail_path`));
    }
    const prefixes = photos.flatMap(photo=>[photo.image_path,photo.thumbnail_path]);
    if (prefixes.some(prefix=>!buyRows.some(buy=>prefix.startsWith(buy.id+'/')))) throw new Error('Unsafe photo cleanup path.');
    if (prefixes.length) {
      const response=await this.api.delete('/storage/v1/object/buy-transaction-images',{data:{prefixes}});
      if(!response.ok()) throw new Error('Test photo cleanup failed.');
    }
    sql(`begin;
      set local session_replication_role = replica;
      create temp table cleanup_customers as select id from public.loot_customers where phone in (${phones}) and name like 'E2E ${this.runId}%';
      create temp table cleanup_buys as select id from public.loot_buy_transactions where customer_id in (select id from cleanup_customers);
      delete from public.loot_customer_buy_submissions where phone in (${phones}) and customer_name like 'E2E ${this.runId}%';
      delete from public.buy_intake_tablets where paired_by in (${actors});
      delete from public.loot_buy_completed_entries where buy_transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_contact_attempts where buy_transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_pricing_worksheets where buy_transaction_id in (select id from cleanup_buys);
      delete from public.loot_activity_events where buy_transaction_id in (select id from cleanup_buys) or customer_id in (select id from cleanup_customers) or actor_user_id in (${actors});
      delete from public.loot_safe_cash_entries where buy_transaction_id in (select id from cleanup_buys);
      delete from public.loot_check_entries where buy_transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_authorizations where buy_transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_transaction_staff where transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_transaction_photos where transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_photos where transaction_id in (select id from cleanup_buys);
      delete from public.loot_buy_transactions where id in (select id from cleanup_buys);
      delete from public.loot_customer_accounts where customer_id in (select id from cleanup_customers);
      delete from public.loot_customers where id in (select id from cleanup_customers);
      delete from public.loot_staff_profiles where user_id in (${actors});
      delete from public.reservation_profiles where id in (${actors});
      commit;`);
    for (const actor of this.actors) {
      const response = await this.api.delete(`/auth/v1/admin/users/${actor.id}`);
      if (!response.ok()) throw new Error('Test account cleanup failed.');
    }
    await this.api.dispose();
  }
}
