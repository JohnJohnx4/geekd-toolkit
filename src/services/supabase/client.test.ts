import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLootBuyCategories, fetchReleases, setReservationsAccessToken } from '../../pages/reservationSupabase';

afterEach(() => {
  setReservationsAccessToken('');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('shared Supabase transport', () => {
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
