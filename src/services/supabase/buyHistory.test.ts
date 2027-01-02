import { describe, expect, it, vi } from 'vitest';
import { getHeaders, requestJson } from './client';
import { fetchCompletedHistoryForExport, type BuyHistoryFilters, type BuyHistoryResponse } from './buyHistory';
import type { LootBuyLogRecord } from './types';

vi.mock('./client', () => ({getHeaders:vi.fn(),requestJson:vi.fn()}));

describe('completed history export', () => {
  it('retrieves all matching pages with the same filters and snapshot', async () => {
    vi.mocked(getHeaders).mockReturnValue({apikey:'',Authorization:'','Content-Type':'application/json'});
    const asOf = '2026-12-10T12:00:00Z';
    const filters: BuyHistoryFilters = {
      search:'Sellers',type:'',dateFrom:'2026-12-01',dateTo:'',timeFrom:'',timeTo:'',
      timezone:'America/New_York',completedOnly:false,heldOnly:false,
    };
    const records = Array.from({length:52},(_,id)=>({id:String(id)} as LootBuyLogRecord));
    const response: BuyHistoryResponse = {
      asOf,counts:{completed:52},groups:{completed:records.slice(0,50)},held:0,types:[],contacts:[],
      settings:{warning_days:2,severe_days:5,follow_up_days:5},
    };
    const requests = vi.mocked(requestJson);
    requests.mockResolvedValueOnce(response).mockResolvedValueOnce({...response,groups:{completed:records.slice(50)}});

    expect(await fetchCompletedHistoryForExport(filters,'newest')).toEqual(records);
    expect(requests).toHaveBeenCalledTimes(2);
    expect(requests.mock.calls.map(([path,request])=>[path,JSON.parse(request?.body as string)])).toEqual([
      ['rpc/buy_history_page',{p_filters:{...filters,completedOnly:true},p_pages:{completed:{offset:0,sort:'newest'}}}],
      ['rpc/buy_history_page',{p_filters:{...filters,asOf,completedOnly:true},p_pages:{completed:{offset:50,sort:'newest'}}}],
    ]);
  });
});
