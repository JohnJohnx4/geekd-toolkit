import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelOwnReservation, deleteArchivedRelease, ensureOwnerReservationProducts, updateReservation } from './reservations';

const request = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ requestJson: request, getHeaders: vi.fn(), encodeFilter: encodeURIComponent }));

describe('reservation product quantities', () => {
  beforeEach(() => vi.resetAllMocks());
  it('sends cancellation through the atomic ownership-checked endpoint', async () => {
    request.mockResolvedValue(undefined);
    await cancelOwnReservation('request');
    expect(request).toHaveBeenCalledWith('rpc/cancel_own_reservation', expect.objectContaining({ method: 'POST', body: JSON.stringify({ p_reservation_id: 'request' }) }));
  });
  it('passes typed confirmation to the archive-only deletion endpoint', async () => {
    request.mockResolvedValue(undefined);
    await deleteArchivedRelease('release', 'DELETE');
    expect(request).toHaveBeenCalledWith('rpc/delete_archived_release', expect.objectContaining({ body: JSON.stringify({ p_release_id: 'release', p_confirmation: 'DELETE' }) }));
  });
  it('automatically requests two of each new Union Arena product for John', async () => {
    request.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'john' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await ensureOwnerReservationProducts('release', 'Union Arena', ['product']);
    expect(JSON.parse(request.mock.calls.find(([path, options]) => path === 'reservations' && options?.method === 'POST')![1].body)).not.toHaveProperty('status');
    const body = JSON.parse(request.mock.calls.at(-1)![1].body);
    expect(body).toEqual([{ reservation_id: 'john', product_id: 'product', status: 'pending', quantity: 2 }]);
  });
  it('keeps the default one-product requests for Linda and Nicole', async () => {
    request.mockResolvedValueOnce([{ id: 'linda' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'nicole' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await ensureOwnerReservationProducts('release', 'Pokemon', ['product']);
    const inserts = request.mock.calls.filter(([path, options]) => path === 'reservation_products' && options?.method === 'POST');
    expect(inserts).toHaveLength(2);
    for (const [, options] of inserts) expect(JSON.parse(options.body)[0].quantity ?? 1).toBe(1);
  });
  it('does not duplicate an automatic product that is already requested', async () => {
    request.mockResolvedValueOnce([{ id: 'john' }]).mockResolvedValueOnce([{ product_id: 'product', quantity: 2 }]);
    await ensureOwnerReservationProducts('release', 'Union Arena', ['product', 'product']);
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('preserves existing quantity and status when editing a reservation', async () => {
    request.mockResolvedValueOnce([{ id: 'reservation' }])
      .mockResolvedValueOnce([{ product_id: 'existing', quantity: 2, status: 'set_aside', created_at: '2026-12-01T12:00:00Z' }])
      .mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
    await updateReservation('reservation', { employee_name: 'John', employee_contact: 'john@example.com', notes: '', product_ids: ['existing', 'new'] });
    expect(JSON.parse(request.mock.calls.at(-1)![1].body)).toEqual([
      { reservation_id: 'reservation', product_id: 'existing', status: 'set_aside', quantity: 2, created_at: '2026-12-01T12:00:00Z' },
      { reservation_id: 'reservation', product_id: 'new', status: 'pending', quantity: 1 },
    ]);
  });
});
