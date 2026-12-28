import type { BuyApprovalStatus } from '../services/supabase/types';

export const cents = (value: string | number) => Math.round(Number(value) * 100);
export type PaymentMethod = 'cash' | 'check' | 'mixed';
type Check = { check_number: string; amount: string | number };

export function isBuyPaymentValid(input: {
  approval: BuyApprovalStatus | null;
  reconciliationRequired: boolean;
  paymentsLoaded: boolean;
  cash: string;
  preparedCash: number;
  existing: Check[];
  checks: Check[];
  method: PaymentMethod;
  mode: 'prepare' | 'complete';
  offer: string | number;
  handoverConfirmed: boolean;
  adjustPayout?: boolean;
  cashReturnConfirmed?: boolean;
}) {
  const { approval, reconciliationRequired, paymentsLoaded, cash, preparedCash, existing, checks, method, mode, offer, handoverConfirmed } = input;
  const checkCents = [...existing, ...checks].reduce((sum, entry) => sum + cents(entry.amount), 0);
  const total = cents(cash) + checkCents;
  const approvalValid = approval && (input.adjustPayout
    ? approval.can_adjust && ((!approval.review_note && total < cents(approval.threshold)) || approval.can_approve)
    : !(approval.required && !approval.approved));
  return Boolean(approvalValid)
    && !reconciliationRequired && paymentsLoaded && cash.trim() !== ''
    && Number(cash) >= 0 && (Number(cash) >= preparedCash || Boolean(input.adjustPayout && input.cashReturnConfirmed))
    && Number.isFinite(total) && total > 0 && total <= 999999999999
    && Math.abs(Number(cash) * 100 - cents(cash)) < 0.0001
    && (mode === 'prepare' ? total <= cents(offer) : total === cents(offer) && handoverConfirmed)
    && (method !== 'mixed' || checkCents > 0 && (cents(cash) > 0 || Boolean(input.adjustPayout) && cents(cash) === 0))
    && checks.every(entry => entry.check_number.trim() && Number(entry.amount) > 0 && Math.abs(Number(entry.amount) * 100 - cents(entry.amount)) < 0.0001)
    && new Set([...existing, ...checks].map(entry => entry.check_number.trim())).size === existing.length + checks.length;
}
