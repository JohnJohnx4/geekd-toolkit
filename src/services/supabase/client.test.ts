import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshReservationsSession } from './auth';
import { mergeEmployeeProfile } from './employees';
import { fetchLootCustomerSummary } from './customers';
import { fetchLootBuyCategories, fetchReleases, setReservationsAccessToken } from '../../pages/reservationSupabase';

afterEach(() => {
  setReservationsAccessToken('');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('shared Supabase transport', () => {
  it('does not grant an employee role from a reservations record alone', () => {
    const result = mergeEmployeeProfile({
      id:'user', display_name:'Customer', contact:'customer@example.test', is_admin:true,
      created_at:'2026-01-01', updated_at:'2026-01-01',
    }, null, 'user');
    expect(result).toMatchObject({is_admin:false,is_active:false,role:'guest'});
  });
  it('shares one rotating refresh request across active screens', async () => {
    const fetchMock = vi.fn(async () => Response.json({
      access_token:'renewed',refresh_token:'next',user:{id:'user'},expires_in:3600,
    }));
    vi.stubGlobal('fetch',fetchMock);
    const sessions = await Promise.all([refreshReservationsSession('token'),refreshReservationsSession('token')]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sessions[0]).toEqual(sessions[1]);
  });
  it('loads customers past the old 500 record limit', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url:string) => {
      const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
      return Response.json(Array.from({length:offset<500?250:1},(_,index)=>({id:offset+index})));
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchLootCustomerSummary()).resolves.toHaveLength(501);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it('uses the same live access token for requests across domain modules', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    setReservationsAccessToken('first-token');
    await fetchLootBuyCategories();
    setReservationsAccessToken('updated-token');
    await fetchReleases();
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer first-token');
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer updated-token');
  });
});
