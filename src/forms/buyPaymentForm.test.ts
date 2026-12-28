import { describe, expect, it } from 'vitest';
import { isBuyPaymentValid } from './buyPaymentForm';

const payment: Parameters<typeof isBuyPaymentValid>[0] = {
  approval: { threshold: 500, required: false, approved: false, can_approve: false },
  reconciliationRequired: false, paymentsLoaded: true, cash: '60', preparedCash: 0,
  existing: [], checks: [], method: 'cash', mode: 'prepare', offer: 100, handoverConfirmed: false,
};

describe('buy payment validation', () => {
  it('requires new approval on a flagged card even when the adjusted payout is below threshold', () => {
    const approval = { ...payment.approval!, required:true, approved:true, can_adjust:true, review_note:'Verify foil' };
    expect(isBuyPaymentValid({ ...payment, approval })).toBe(true);
    expect(isBuyPaymentValid({ ...payment, approval, adjustPayout:true })).toBe(false);
    expect(isBuyPaymentValid({ ...payment, approval:{ ...approval, can_approve:true }, adjustPayout:true })).toBe(true);
  });
  it('allows an inline payout reduction only with adjustment permission and physical return confirmation', () => {
    const adjusted = { ...payment, cash: '99', preparedCash: 100, offer: 99, adjustPayout: true,
      approval: { threshold: 500, required: false, approved: false, can_approve: false, can_adjust: true } };
    expect(isBuyPaymentValid(adjusted)).toBe(false);
    expect(isBuyPaymentValid({ ...adjusted, cashReturnConfirmed: true })).toBe(true);
    expect(isBuyPaymentValid({ ...adjusted, cashReturnConfirmed: true, approval: { ...adjusted.approval, can_adjust: false } })).toBe(false);
  });
  it('rechecks authorization for the adjusted payout instead of reusing approval of the old amount', () => {
    const adjusted = { ...payment, cash: '501', offer: 501, adjustPayout: true,
      approval: { threshold: 500, required: false, approved: true, can_approve: false, can_adjust: true } };
    expect(isBuyPaymentValid(adjusted)).toBe(false);
    expect(isBuyPaymentValid({ ...adjusted, approval: { ...adjusted.approval, can_approve: true } })).toBe(true);
  });
  it('can round away the last cash cents while preserving a linked check', () => {
    expect(isBuyPaymentValid({ ...payment, cash: '0', preparedCash: 0.75, offer: 60, method: 'mixed',
      existing: [{ check_number: '1', amount: 60 }], adjustPayout: true, cashReturnConfirmed: true,
      approval: { ...payment.approval!, can_adjust: true } })).toBe(true);
  });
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
