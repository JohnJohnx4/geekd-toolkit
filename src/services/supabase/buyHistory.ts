import { getHeaders, requestJson } from './client';
import type { BuyContactSummary, BuyWorkflowSettings } from './buyWorkflow';
import type { LootBuyLogRecord } from './types';
import type { BuyHistoryGroup, BuyLogSectionId } from '../../utils/buyStages';

export const BUY_HISTORY_PAGE_SIZE = 50;
export type BuyHistorySort = 'oldest' | 'newest' | 'pickup_ready' | 'value' | 'employee';
export type BuyHistoryFilters = {
  search: string; type: string; dateFrom: string; dateTo: string; timeFrom: string; timeTo: string;
  timezone: string; stage?: BuyLogSectionId; completedOnly: boolean; heldOnly: boolean; asOf?: string;
};
export type BuyHistoryPages = Partial<Record<BuyHistoryGroup,{offset:number;sort:BuyHistorySort}>>;
export type BuyHistoryResponse = {
  asOf: string; settings: BuyWorkflowSettings; held: number; types: string[];
  counts: Partial<Record<BuyHistoryGroup,number>>;
  groups: Partial<Record<BuyHistoryGroup,LootBuyLogRecord[]>>;
  contacts: BuyContactSummary[];
};

export function fetchBuyHistoryPage(filters:BuyHistoryFilters,pages:BuyHistoryPages,signal?:AbortSignal) {
  return requestJson<BuyHistoryResponse>('rpc/buy_history_page',{
    method:'POST',headers:getHeaders(),body:JSON.stringify({p_filters:filters,p_pages:pages}),signal,
  });
}

export async function fetchCompletedHistoryForExport(filters:BuyHistoryFilters,sort:BuyHistorySort,signal?:AbortSignal) {
  const rows = new Map<string,LootBuyLogRecord>();
  let asOf=filters.asOf;
  for(let offset=0;;offset+=BUY_HISTORY_PAGE_SIZE) {
    const response=await fetchBuyHistoryPage({...filters,asOf,completedOnly:true},{completed:{offset,sort}},signal);
    asOf=response.asOf;
    const page=response.groups.completed ?? [];
    for(const row of page) rows.set(row.id,row);
    if(page.length<BUY_HISTORY_PAGE_SIZE || offset+page.length>=(response.counts.completed ?? 0)) return [...rows.values()];
  }
}
