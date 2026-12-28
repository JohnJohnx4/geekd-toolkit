export type BulkLot = { count: string; price: string; game?: string };

export const filledLots = (lots: BulkLot[] = []) => lots.filter(row => row.count || row.price);

export function savedLots(lots?: BulkLot[] | null) {
  const rows = filledLots(lots ?? []);
  return rows.length ? rows : null;
}

export const validLots = (lots?: BulkLot[]) => filledLots(lots).every(({count, price}) =>
  /^[0-9]{1,9}$/.test(count) && Number(count) > 0 &&
  /^(?:[0-9]{1,7}(?:\.[0-9]{0,5})?|\.[0-9]{1,5})$/.test(price) && Number(price) > 0
);

// Use hundred-thousandths of a dollar so a cent per thousand is representable.
export function lotCents({ count, price }: BulkLot) {
  const units = Math.round(Number(price) * 100000);
  return Math.round(Math.max(0, units || 0) * Math.max(0, Math.trunc(Number(count)) || 0) / 1000);
}

export const bulkTotal = (lots: BulkLot[]) =>
  (lots.reduce((sum, lot) => sum + lotCents(lot), 0) / 100).toFixed(2);
