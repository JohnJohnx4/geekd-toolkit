import { describe, expect, it } from 'vitest';
import { isBuyPaymentValid } from './buyPaymentForm';

const payment: Parameters<typeof isBuyPaymentValid>[0] = {
  approval: { threshold: 500, required: false, approved: false, can_approve: false },
  reconciliationRequired: false, paymentsLoaded: true, cash: '60', preparedCash: 0,
  existing: [], checks: [], method: 'cash', mode: 'prepare', offer: 100, handoverConfirmed: false,
};

describe('buy payment validation', () => {
  it('allows partial preparation but requires an exact confirmed handover', () => {
    expect(isBuyPaymentValid(payment)).toBe(true);
    expect(isBuyPaymentValid({ ...payment, mode: 'complete' })).toBe(false);
    expect(isBuyPaymentValid({ ...payment, mode: 'complete', cash: '100', handoverConfirmed: true })).toBe(true);
  });
  it.each([
    { approval: null }, { paymentsLoaded: false }, { reconciliationRequired: true },
    { cash: '' }, { cash: 'NaN' }, { cash: '101' }, { preparedCash: 61 },
    { approval: { threshold: 50, required: true, approved: false, can_approve: true } },
    { method: 'mixed' as const },
    { checks: [{ check_number: '', amount: '10' }] },
    { existing: [{ check_number: '1', amount: 10 }], checks: [{ check_number: ' 1 ', amount: '10' }] },
  ])('rejects invalid or unsafe payment state: %j', (overrides) => {
    expect(isBuyPaymentValid({ ...payment, ...overrides })).toBe(false);
  });
});
