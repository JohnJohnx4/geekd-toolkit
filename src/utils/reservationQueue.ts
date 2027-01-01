import type { ReleaseProductRecord, ReservationProductRecord, ReservationRecord } from '../services/supabase/types';

export function groupReservationQueueProducts(products: ReleaseProductRecord[], reservations: ReservationRecord[], entries: ReservationProductRecord[], showCanceled = false) {
  const byId = new Map(reservations.map(reservation => [reservation.id, reservation]));
  return [...products].sort((a, b) => {
    if (Boolean(a.release_date) !== Boolean(b.release_date)) return a.release_date ? -1 : 1;
    return (a.release_date || '').localeCompare(b.release_date || '') || a.sort_order - b.sort_order || a.name.localeCompare(b.name);
  }).map(product => {
    const employees = entries.filter(entry => entry.product_id === product.id && byId.has(entry.reservation_id))
      .map(entry => ({ entry, reservation: byId.get(entry.reservation_id)! }))
      .filter(({ entry }) => showCanceled || entry.status !== 'canceled')
      .sort((a, b) => (Date.parse(a.entry.created_at || a.reservation.created_at) || 0) - (Date.parse(b.entry.created_at || b.reservation.created_at) || 0)
        || a.reservation.id.localeCompare(b.reservation.id));
    return { product, employees, quantity: employees.reduce((sum, row) => sum + (row.entry.quantity ?? 1), 0) };
  }).filter(group => group.employees.length > 0);
}

export function summarizeReservationProducts(statuses: ReservationProductRecord['status'][]) {
  if (!statuses.length) return 'empty' as const;
  return statuses.every(status => status === statuses[0]) ? statuses[0] : 'mixed' as const;
}
