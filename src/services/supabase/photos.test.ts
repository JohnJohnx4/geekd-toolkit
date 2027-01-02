import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLootBuyPhotos, signLootBuyPhoto } from './photos';
const request=vi.hoisted(()=>vi.fn());
vi.mock('./client',()=>({supabaseUrl:'http://127.0.0.1:55221',publishableKey:'local-key',reservationsAccessToken:'employee-session',encodeStoragePath:(path:string)=>path.split('/').map(encodeURIComponent).join('/'),getHeaders:(prefer?:string)=>({'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})}),requestJson:request,createStorageObjectPath:vi.fn()}));
const photo={id:'photo-1',image:new File(['image'],'image.jpg',{type:'image/jpeg'}),thumbnail:new File(['thumb'],'thumbnail.jpg',{type:'image/jpeg'})};
describe('private photo persistence and retries',()=>{
  const fetchMock=vi.fn();
  beforeEach(()=>{vi.resetAllMocks();request.mockResolvedValue([]);fetchMock.mockImplementation(async()=>new Response('{}',{status:200}));vi.stubGlobal('fetch',fetchMock);});
  afterEach(()=>vi.unstubAllGlobals());
  it('uploads both JPEGs before attaching the photo record with stable paths',async()=>{
    await saveLootBuyPhotos('buy-1',[photo]);
    expect(fetchMock.mock.calls.map(call=>call[0])).toEqual(['http://127.0.0.1:55221/storage/v1/object/buy-transaction-images/buy-1/photo-1/image.jpg','http://127.0.0.1:55221/storage/v1/object/buy-transaction-images/buy-1/photo-1/thumbnail.jpg']);
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({'Content-Type':'image/jpeg','x-upsert':'true',Authorization:'Bearer employee-session'});
    expect(request).toHaveBeenLastCalledWith('loot_buy_photos?on_conflict=id',expect.objectContaining({method:'POST',body:JSON.stringify({id:'photo-1',transaction_id:'buy-1',image_path:'buy-1/photo-1/image.jpg',thumbnail_path:'buy-1/photo-1/thumbnail.jpg'})}));
  });
  it.each([0,1])('does not create metadata if upload %i fails, and safely retries the same paths',async failed=>{
    fetchMock.mockImplementation(async(url:string)=>url.endsWith(failed?'thumbnail.jpg':'image.jpg')?new Response('Upload failed',{status:400}):new Response('{}',{status:200}));
    await expect(saveLootBuyPhotos('buy-1',[photo])).rejects.toThrow('Upload failed');
    expect(request.mock.calls.filter(call=>call[1]?.method==='POST')).toHaveLength(0);
    fetchMock.mockImplementation(async()=>new Response('{}',{status:200}));await saveLootBuyPhotos('buy-1',[photo]);
    expect(request.mock.calls.filter(call=>call[1]?.method==='POST')).toHaveLength(1);
  });
  it('skips already attached photos rather than uploading or inserting twice',async()=>{
    request.mockResolvedValue([{id:photo.id}]);await saveLootBuyPhotos('buy-1',[photo]);expect(fetchMock).not.toHaveBeenCalled();expect(request).toHaveBeenCalledOnce();
  });
  it('can retry a database-record failure after the objects were uploaded',async()=>{
    request.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Database offline')).mockResolvedValue([]);
    await expect(saveLootBuyPhotos('buy-1',[photo])).rejects.toThrow('Database offline');await saveLootBuyPhotos('buy-1',[photo]);
    expect(fetchMock).toHaveBeenCalledTimes(4);expect(fetchMock.mock.calls.every(call=>call[1].headers['x-upsert']==='true')).toBe(true);
  });
  it('uses expiring private signed URLs and rejects a signing failure',async()=>{
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({signedURL:'/object/sign/private?token=test'})));
    expect(await signLootBuyPhoto('buy/photo/image.jpg')).toBe('http://127.0.0.1:55221/storage/v1/object/sign/private?token=test');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({expiresIn:300});
    await signLootBuyPhoto('buy/photo/image.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.spyOn(Date,'now').mockReturnValueOnce(Date.now()+240001);
    fetchMock.mockResolvedValueOnce(new Response('{}',{status:400}));await expect(signLootBuyPhoto('buy/photo/image.jpg')).rejects.toThrow('Unable to load');
  });
});
