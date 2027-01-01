import { describe, expect, it } from 'vitest';
import type { ReleaseProductRecord, ReservationProductRecord, ReservationRecord } from '../services/supabase/types';
import { groupReservationQueueProducts, summarizeReservationProducts } from './reservationQueue';

export const product = (id: string, values: Partial<ReleaseProductRecord> = {}): ReleaseProductRecord => ({ id, release_id: 'release', name: id, description: null, release_date: null, sort_order: 0, is_active: true, created_at: '2026-12-01T10:00:00Z', ...values });
export const reservation = (id: string, values: Partial<ReservationRecord> = {}): ReservationRecord => ({ id, release_id: 'release', user_id: id, employee_name: id, employee_contact: null, notes: null, created_at: '2026-12-01T10:00:00Z', ...values });
export const entry = (reservationId: string, productId: string, values: Partial<ReservationProductRecord> = {}): ReservationProductRecord => ({ reservation_id: reservationId, product_id: productId, status: 'pending', quantity: 1, created_at: '2026-12-01T10:00:00Z', ...values });

describe('product-first reservation queue', () => {
  it('groups employees under each product instead of repeating products for each employee', () => {
    const groups = groupReservationQueueProducts([product('Box'), product('Bundle')], [reservation('Amy'), reservation('John')], [entry('Amy', 'Box'), entry('John', 'Box', { quantity: 2 }), entry('John', 'Bundle')]);
    expect(groups.map(group => group.product.name)).toEqual(['Box', 'Bundle']);
    expect(groups[0].employees.map(row => row.reservation.employee_name)).toEqual(['Amy', 'John']);
    expect(groups[0].quantity).toBe(3);
  });
  it('uses product request timestamps for first-come ordering, not names or original release request time', () => {
    const groups = groupReservationQueueProducts([product('Box')], [reservation('Amy'), reservation('Zed')], [entry('Amy', 'Box', { created_at: '2026-12-03T10:00:00Z' }), entry('Zed', 'Box', { created_at: '2026-12-02T10:00:00Z' })]);
    expect(groups[0].employees.map(row => row.reservation.id)).toEqual(['Zed', 'Amy']);
  });
  it('excludes canceled products by default, retaining them when requested', () => {
    const products = [product('Box')], requests = [reservation('canceled'), reservation('active')];
    const entries = [entry('canceled', 'Box', { status: 'canceled' }), entry('active', 'Box', { status: 'canceled' })];
    expect(groupReservationQueueProducts(products, requests, entries)).toEqual([]);
    expect(groupReservationQueueProducts(products, requests, entries, true)[0].employees).toHaveLength(2);
  });
  it('ignores legacy request-level status when a product is still pending', () => {
    const legacy = { ...reservation('Amy'), status: 'canceled' };
    expect(groupReservationQueueProducts([product('Box')], [legacy], [entry('Amy', 'Box')])[0].employees).toHaveLength(1);
  });
  it('derives summaries only from product statuses', () => {
    expect(summarizeReservationProducts(['pending', 'set_aside'])).toBe('mixed');
    expect(summarizeReservationProducts(['canceled', 'canceled'])).toBe('canceled');
    expect(summarizeReservationProducts(['denied'])).toBe('denied');
    expect(summarizeReservationProducts([])).toBe('empty');
  });
  it('sorts dated products first, then display order, without mutating the input', () => {
    const products = [product('TBD'), product('Later', { release_date: '2027-01-01' }), product('Soon', { release_date: '2026-12-01' })];
    const result = groupReservationQueueProducts(products, [reservation('Amy')], products.map(p => entry('Amy', p.id)));
    expect(result.map(group => group.product.id)).toEqual(['Soon', 'Later', 'TBD']);
    expect(products[0].id).toBe('TBD');
  });
  it('retains requests for archived products and defaults legacy quantities to one', () => {
    const result = groupReservationQueueProducts([product('Box', { is_active: false })], [reservation('Amy')], [entry('Amy', 'Box', { quantity: undefined })]);
    expect(result[0].quantity).toBe(1);
  });
  it('ignores unrelated and unrequested products and keeps deterministic timestamp ties', () => {
    const result = groupReservationQueueProducts([product('Box'), product('Empty')], [reservation('b'), reservation('a')], [entry('b', 'Box'), entry('missing', 'Box'), entry('a', 'Box')]);
    expect(result).toHaveLength(1);
    expect(result[0].employees.map(row => row.reservation.id)).toEqual(['a', 'b']);
  });
});
