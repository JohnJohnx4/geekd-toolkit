import { describe, expect, it } from 'vitest';
import type { LootBuyLogRecord } from '../services/supabase/types';
import { defaultBuyWorkflowSettings as settings, type BuyContactSummary } from '../services/supabase/buyWorkflow';
import { getBuyQueueGroup, sortBuyQueue } from './buyQueue';
const now = Date.parse('2026-12-20T12:00:00Z');
const day = 86400000;
const buy = (id: string, days: number, extra: Partial<LootBuyLogRecord> = {}) => ({ id, submitted_at: new Date(now - days * day).toISOString(), transaction_date: '2026-01-01', priced_by_staff_ids: [], ...extra } as LootBuyLogRecord);
describe('buy queue grouping', () => {
  it('honors custom timing and changes priority only after the precise threshold', () => {
    const row=buy('custom',4),custom={warning_days:4,severe_days:9,follow_up_days:2};
    expect(getBuyQueueGroup(row,custom,undefined,undefined,now)?.id).toBe('new');
    expect(getBuyQueueGroup(row,custom,undefined,undefined,now+1)?.id).toBe('aging');
    expect(getBuyQueueGroup(buy('severe',9),custom,undefined,undefined,now+1)?.id).toBe('severe');
  });
  it('does not claim another employee\'s work when the current account has no staff ID',()=>{
    expect(getBuyQueueGroup(buy('work',1,{is_in_progress:true,priced_by_staff_ids:['someone']}),settings,undefined,undefined,now)?.id).toBe('others');
  });
  it('uses stable ties and leaves completed and cancelled buys out of operational priority groups',()=>{
    expect(sortBuyQueue([buy('b',1),buy('a',1)],'newest',settings,new Map(),undefined,now).map(row=>row.id)).toEqual(['a','b']);
    expect(getBuyQueueGroup(buy('done',9,{contact_status:'picked_up'}),settings,undefined,undefined,now)).toBeNull();
    expect(getBuyQueueGroup(buy('cancelled',9,{customer_decision:'declined'}),settings,undefined,undefined,now)).toBeNull();
  });
  it('sorts new entries by submission time rather than the transaction date', () => {
    expect(sortBuyQueue([buy('old',1),buy('new',0)],'newest',settings,new Map(),undefined,now).map(row=>row.id)).toEqual(['new','old']);
  });
  it('prioritizes severe and aging entries and respects exact day boundaries', () => {
    expect(getBuyQueueGroup(buy('a',2),settings,undefined,undefined,now)?.id).toBe('new');
    expect(getBuyQueueGroup(buy('a',5),settings,undefined,undefined,now)?.id).toBe('aging');
    expect(sortBuyQueue([buy('new',0),buy('aging',3),buy('severe',6)],'newest',settings,new Map(),undefined,now).map(row=>row.id)).toEqual(['severe','aging','new']);
  });
  it('shows your work before other supervisors and does not mutate the list', () => {
    const rows = [buy('other',0,{is_in_progress:true,priced_by_staff_ids:['other']}),buy('mine',1,{is_in_progress:true,priced_by_staff_ids:['me']})];
    expect(sortBuyQueue(rows,'newest',settings,new Map(),'me',now).map(row=>row.id)).toEqual(['mine','other']);
    expect(rows[0].id).toBe('other');
  });
  it('distinguishes unanswered calls, old contact, and unknown legacy timestamps', () => {
    const row = buy('a',10,{cash_ready:true,contact_status:'contacted_awaiting_pickup'});
    const contact: BuyContactSummary = { buy_transaction_id:'a',last_contact_at:new Date(now-6*day).toISOString(),outcome:'left_message',staff_label:'Employee' };
    expect(getBuyQueueGroup(row,settings,contact,undefined,now)?.id).toBe('follow_up');
    expect(getBuyQueueGroup(row,settings,{...contact,outcome:'no_answer'},undefined,now)?.id).toBe('needs_contact');
    expect(getBuyQueueGroup(row,settings,undefined,undefined,now)?.id).toBe('contacted');
    expect(getBuyQueueGroup(row,{...settings,follow_up_days:7},contact,undefined,now)?.id).toBe('contacted');
  });
});
