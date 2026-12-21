import { requestJson } from './client';
import type { SavedBuyPricingWorksheet } from '../../forms/buyPricingWorksheet';
export async function fetchBuyPricingWorksheet(id: string) {
  const rows = await requestJson<SavedBuyPricingWorksheet[]>(`loot_buy_pricing_worksheets?buy_transaction_id=eq.${encodeURIComponent(id)}&select=singles,bulk,revision`);
  return rows[0] || null;
}
