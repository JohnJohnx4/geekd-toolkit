import { getHeaders, requestJson } from './client';

export type BuyWorkflowSettings = { warning_days: number; severe_days: number; follow_up_days: number };
export type BuyContactOutcome = 'answered' | 'left_message' | 'no_answer' | 'in_person';
export type BuyContactSummary = { buy_transaction_id: string; last_contact_at: string; outcome: BuyContactOutcome; staff_label: string };
export const defaultBuyWorkflowSettings: BuyWorkflowSettings = { warning_days: 2, severe_days: 5, follow_up_days: 5 };
export async function fetchBuyWorkflowSettings() {
  const rows = await requestJson<BuyWorkflowSettings[]>('loot_buy_workflow_settings?id=eq.true&select=warning_days,severe_days,follow_up_days');
  if (!rows[0]) throw new Error('Buy workflow settings are unavailable. Apply the latest migrations.');
  return rows[0];
}
export async function saveBuyWorkflowSettings(values: BuyWorkflowSettings) {
  const rows = await requestJson<BuyWorkflowSettings[]>('loot_buy_workflow_settings?id=eq.true', {
    method: 'PATCH', headers: getHeaders('return=representation'), body: JSON.stringify(values),
  });
  if (rows.length !== 1) throw new Error('Admin access is required to save buy queue timing.');
}
export const fetchBuyContactSummaries = () => requestJson<BuyContactSummary[]>('rpc/loot_buy_contact_summary', { method: 'POST', headers: getHeaders(), body: '{}' });
export const recordBuyContact = (id: string, outcome: BuyContactOutcome) => requestJson<void>('rpc/record_loot_buy_contact', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id, p_outcome: outcome }),
});
export type CompletedBuyEntry = {
  customer_name: string; customer_phone: string; customer_id_number?: string;
  transaction_date: string; container?: string; notes?: string; buy_type: string;
  buy_items: Array<{ category_id: string; format: 'singles' | 'sealed' }>;
  highest_card_price?: number | null;
  bulk_lots?: import('../../utils/bulkPricing').BulkLot[] | null;
  appraised_value: number; cash_offer: number; bulk_appraised_value: number; bulk_cash_offer: number; confirmed: boolean;
};
export const createCompletedBuy = (requestId: string, entry: CompletedBuyEntry, cash: number, checks: Array<{ check_number: string; amount: number }>) => requestJson<string>('rpc/create_completed_loot_buy', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_request_id: requestId, p_entry: entry, p_cash_amount: cash, p_checks: checks }),
});
