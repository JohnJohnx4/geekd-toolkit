import type { LootBuyLogRecord } from '../services/supabase/types';

export const businessDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
export const isPurchase = (b: LootBuyLogRecord) => b.customer_decision === 'accepted' && !b.passed_on;
export const isSingles = (b: LootBuyLogRecord) =>
  isPurchase(b) && b.buy_items?.length > 0 && b.buy_items.every((item) => item.format === 'singles');
export const cents = (amount: number) => Math.round(amount * 100);
export function splitSale(price: number, percent: number, rate: number) {
  const fee = Math.round((cents(price) * cents(rate)) / 10000);
  const net = cents(price) - fee;
  const employee = Math.round((net * cents(percent)) / 10000);
  return { fee: fee / 100, employee: employee / 100, store: (net - employee) / 100 };
}
export type ShowRow = {
  id: string;
  transaction_date: string;
  show_name: string;
  transaction_type: 'buy' | 'sell' | 'trade' | 'partial_trade';
  appraised_value: number;
  cash_offered: number;
  change_given: number;
  payment_method: string | null;
  trade_cash_direction: string | null;
  trade_cash_amount: number;
  trade_cash_payment_method: string | null;
  staff_label: string;
  notes: string;
};
export function showSummary(rows: ShowRow[]) {
  const groups = new Map<string, { in: number; out: number; value: number; count: number }>();
  for (const row of rows) {
    const group = groups.get(row.show_name) ?? { in: 0, out: 0, value: 0, count: 0 };
    group.count++;
    group.value += cents(row.appraised_value);
    if (row.transaction_type === 'buy') group.out += cents(row.cash_offered);
    if (row.transaction_type === 'sell') group.in += cents(row.appraised_value);
    if (row.transaction_type === 'partial_trade' && row.trade_cash_direction)
      group[row.trade_cash_direction === 'geekd_paid' ? 'out' : 'in'] += cents(row.trade_cash_amount);
    groups.set(row.show_name, group);
  }
  return Array.from(groups, ([name, g]) => ({
    name,
    count: g.count,
    in: g.in / 100,
    out: g.out / 100,
    value: g.value / 100,
  }));
}
export function completedCsv(
  rows: LootBuyLogRecord[],
  staff: (row: LootBuyLogRecord, pricing: boolean) => string,
) {
  const field = (v: unknown) => {
    const text = String(v ?? '');
    return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  return [
    'Date,Customer,Phone,Buy Type,Total Value,Cash Paid,Payout %,Accepted By,Supervisor',
    ...rows.map((row) =>
      [
        row.transaction_date,
        row.customer_name,
        row.customer_phone,
        row.buy_type,
        Number(row.total_appraised_value).toFixed(2),
        isPurchase(row) ? Number(row.total_cash_offer).toFixed(2) : '0.00',
        isPurchase(row) ? Number(row.payout_percentage).toFixed(2) : '0.00',
        staff(row, false),
        staff(row, true),
      ]
        .map(field)
        .join(','),
    ),
  ].join('\r\n');
}
