import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLootBuyLog } from './buys';
const request=vi.hoisted(()=>vi.fn());
vi.mock('./client',()=>({requestJson:request,getHeaders:vi.fn(),encodeFilter:encodeURIComponent,normalizePhoneNumber:vi.fn()}));
describe('buy queue pagination',()=>{
  beforeEach(()=>vi.resetAllMocks());
  it('loads beyond 250 buys so older records are not silently omitted',async()=>{
    const first=Array.from({length:250},(_,id)=>({id:String(id)}));request.mockResolvedValueOnce(first).mockResolvedValueOnce([{id:'old-buy'}]);
    const rows=await fetchLootBuyLog();expect(rows).toHaveLength(251);expect(rows.at(-1)?.id).toBe('old-buy');
    expect(request.mock.calls[1][0]).toContain('offset=250');
  });
  it('deduplicates records that move between pages',async()=>{
    const first=Array.from({length:250},(_,id)=>({id:String(id)}));request.mockResolvedValueOnce(first).mockResolvedValueOnce([{id:'0',notes:'updated'}]);
    const rows=await fetchLootBuyLog();expect(rows).toHaveLength(250);expect(rows[0].notes).toBe('updated');
  });
  it('fetches a terminating empty page when the result is exactly one full page',async()=>{
    request.mockResolvedValueOnce(Array.from({length:250},(_,id)=>({id:String(id)}))).mockResolvedValueOnce([]);
    expect(await fetchLootBuyLog()).toHaveLength(250);expect(request).toHaveBeenCalledTimes(2);
  });
  it('does not return a silently incomplete queue when a later page fails',async()=>{
    request.mockResolvedValueOnce(Array.from({length:250},(_,id)=>({id:String(id)}))).mockRejectedValueOnce(new Error('Offline'));
    await expect(fetchLootBuyLog()).rejects.toThrow('Offline');
  });
});
