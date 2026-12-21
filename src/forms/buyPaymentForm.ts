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
}) {
  const { approval, reconciliationRequired, paymentsLoaded, cash, preparedCash, existing, checks, method, mode, offer, handoverConfirmed } = input;
  const checkCents = [...existing, ...checks].reduce((sum, entry) => sum + cents(entry.amount), 0);
  const total = cents(cash) + checkCents;
  return Boolean(approval && !(approval.required && !approval.approved))
    && !reconciliationRequired && paymentsLoaded && cash.trim() !== ''
    && Number(cash) >= preparedCash && Number.isFinite(total) && total > 0
    && (mode === 'prepare' ? total <= cents(offer) : total === cents(offer) && handoverConfirmed)
    && (method !== 'mixed' || cents(cash) > 0 && checkCents > 0)
    && checks.every(entry => entry.check_number.trim() && Number(entry.amount) > 0)
    && new Set([...existing, ...checks].map(entry => entry.check_number.trim())).size === existing.length + checks.length;
}
