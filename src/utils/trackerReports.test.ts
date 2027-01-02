import { describe, expect, it } from 'vitest';
import { completedCsv, isSingles, showSummary, splitSale, type ShowRow } from './trackerReports';
import type { LootBuyLogRecord } from '../services/supabase/types';
import { dailyEmbed } from './dailySummary';

describe('tracker reconciliation', () => {
  it('takes the Square fee before the split and keeps every cent', () => {
    expect(splitSale(100, 70, 2.5)).toEqual({ employee: 68.25, fee: 2.5, store: 29.25 });
    expect(splitSale(0.2, 50, 2.5)).toEqual({ employee: 0.1, fee: 0.01, store: 0.09 });
    expect(splitSale(10.01, 100, 0)).toEqual({ employee: 10.01, fee: 0, store: 0 });
  });
  it('keeps mixed, ambiguous and declined purchases out of singles', () => {
    const buy = { customer_decision: 'accepted', buy_items: [{ format: 'singles' }] } as LootBuyLogRecord;
    expect(isSingles(buy)).toBe(true);
    expect(isSingles({ ...buy, customer_decision: 'declined' })).toBe(false);
    expect(isSingles({ ...buy, passed_on: true })).toBe(false);
    for (const format of ['unspecified', 'sealed'] as const)
      expect(isSingles({ ...buy, buy_items: [...buy.buy_items, { category_id: 't', format }] })).toBe(false);
  });
  it('counts cash legs of partial trades in the right direction and separates shows', () => {
    const make = (row: Partial<ShowRow>) =>
      ({
        show_name: 'A',
        appraised_value: 50,
        transaction_type: 'partial_trade',
        trade_cash_amount: 15,
        ...row,
      }) as ShowRow;
    expect(
      showSummary([
        make({ trade_cash_direction: 'geekd_paid' }),
        make({ trade_cash_direction: 'customer_paid' }),
        make({ transaction_type: 'sell', change_given: 10 }),
        make({ transaction_type: 'buy', cash_offered: 25 }),
        make({ show_name: 'B', transaction_type: 'trade' }),
      ]),
    ).toEqual([
      { name: 'A', value: 200, in: 65, out: 40, count: 4 },
      { name: 'B', value: 50, in: 0, out: 0, count: 1 },
    ]);
  });
  it('quotes commas and formulas, omits IDs and never reports declined offers as paid', () => {
    const output = completedCsv(
      [
        {
          customer_name: '=1+2',
          customer_id_number: 'private',
          customer_decision: 'declined',
          total_cash_offer: 40,
          total_appraised_value: 100,
        } as LootBuyLogRecord,
      ],
      () => 'One, Two',
    );
    expect(output).toContain("'=1+2");
    expect(output).not.toContain('private');
    expect(output).not.toContain('40.00');
    expect(output).toContain('"One, Two"');
  });
  it('shows the separate roll line and includes it once in the estimate', () => {
    const embed = dailyEmbed({
      day: '2027-01-01',
      poster: 'Fixture',
      has_count: true,
      bills: 120,
      coins: 11,
      deposits: 1000,
      rolls: { 25: 1, 1: 2 },
      open: 5,
      review: 3,
      needed: 100,
      completed: 4,
      counts: { opening: 120 },
      movements: { Buy: [0, 120] },
    });
    expect(embed.description).toContain('$1,131.00');
    expect(embed.fields.map((f) => f.value).join(' ')).toContain('Q1 D0 N0 P2');
  });
});
