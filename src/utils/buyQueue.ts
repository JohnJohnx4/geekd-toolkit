import type { LootBuyLogRecord } from '../services/supabase/types';
import type { BuyContactSummary, BuyWorkflowSettings } from '../services/supabase/buyWorkflow';
import { getBuyStage } from './buyStages';

export type BuyQueueGroup = { id: string; label: string; priority: number; severity?: 'warning' | 'error' };
const day = 86400000;
export function getBuyQueueGroup(buy: LootBuyLogRecord, settings: BuyWorkflowSettings, contact: BuyContactSummary | undefined, staffId: string | undefined, now = Date.now()): BuyQueueGroup | null {
  const stage = getBuyStage(buy);
  if (buy.payment_review) return {id:'review',label:'Payment review required',priority:-2,severity:'error'};
  if (stage === 'needs_pricing') {
    const age = now - new Date(buy.submitted_at).getTime();
    if (age > settings.severe_days * day) return { id: 'severe', label: `Severe priority: over ${settings.severe_days} days`, priority: 0, severity: 'error' };
    if (age > settings.warning_days * day) return { id: 'aging', label: `Priority: over ${settings.warning_days} days`, priority: 1, severity: 'warning' };
    return { id: 'new', label: 'New entries', priority: 2 };
  }
  if (stage === 'in_progress') return staffId && buy.priced_by_staff_ids?.includes(staffId)
    ? { id: 'mine', label: 'Your in-progress buys', priority: 0 }
    : { id: 'others', label: 'Other in-progress buys', priority: 1 };
  if (stage === 'needs_payment') return { id: 'needs_payment', label: 'Prepare payment', priority: -1 };
  if (stage === 'ready_for_pickup') {
    if (contact?.outcome === 'no_answer' || !contact && buy.contact_status !== 'contacted_awaiting_pickup') return { id: 'needs_contact', label: 'Needs contact', priority: 0 };
    if (contact && now - new Date(contact.last_contact_at).getTime() > settings.follow_up_days * day) return { id: 'follow_up', label: `Follow up: contacted over ${settings.follow_up_days} days ago`, priority: 1, severity: 'warning' };
    return { id: 'contacted', label: 'Contacted', priority: 2 };
  }
  return null;
}
export function sortBuyQueue(rows: LootBuyLogRecord[], direction: 'oldest' | 'newest' | 'pickup_ready' | 'value' | 'employee', settings: BuyWorkflowSettings, contacts: Map<string, BuyContactSummary>, staffId?: string, now = Date.now(), employee=(row:LootBuyLogRecord)=>row.legacy_accepted_by||'') {
  return [...rows].sort((a, b) => {
    if (direction === 'pickup_ready') {
      const pickupOrder = Number(getBuyStage(b)==='ready_for_pickup')-Number(getBuyStage(a)==='ready_for_pickup');
      if (pickupOrder) return pickupOrder;
    }
    const priority = (getBuyQueueGroup(a, settings, contacts.get(a.id), staffId, now)?.priority || 0) - (getBuyQueueGroup(b, settings, contacts.get(b.id), staffId, now)?.priority || 0);
    if (priority) return priority;
    if(direction==='value')return b.total_appraised_value-a.total_appraised_value;
    if(direction==='employee')return employee(a).localeCompare(employee(b));
    const time = (buy: LootBuyLogRecord) => { const value = Date.parse(buy.submitted_at || buy.transaction_date); return Number.isFinite(value) ? value : 0; };
    return (direction === 'newest' ? time(b) - time(a) : time(a) - time(b)) || a.id.localeCompare(b.id);
  });
}
