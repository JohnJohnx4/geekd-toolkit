import { describe, expect, it } from 'vitest';
import type { LootBuyLogRecord } from '../services/supabase/types';
import { areFormsEqual, createBuyEditPayload, createEditForm, getChangeSummary, validateBuyEdit } from './buyEditForm';

const row = {
  customer_name: 'Seller', customer_phone: '4075551234', transaction_date: '2026-12-20',
  buy_type: 'Pokemon - Singles', buy_items: [], number_of_items: 25, container: 'Box',
  appraised_value: 100, cash_offer: 60, bulk_appraised_value: 20, bulk_cash_offer: 5,
  notes: '', is_in_progress: true, cash_ready: true, contact_status: 'not_contacted',
  customer_decision: 'accepted',
} as unknown as LootBuyLogRecord;

describe('buy edit form model', () => {
  it('normalizes harmless formatting when comparing forms', () => {
    const form = createEditForm(row);
    expect(areFormsEqual(form, { ...form, customer_name: ' Seller ', cash_offer: '060.00', customer_phone: '(407) 555-1234' })).toBe(true);
    expect(getChangeSummary(row, form)).toEqual([]);
  });

  it('validates counts, categories, dirty state, and completion separately', () => {
    const form = createEditForm(row);
    const options = { completePricing: false, working: true, hasChanges: true };
    expect(validateBuyEdit(form, options)).toBeNull();
    expect(validateBuyEdit({ ...form, number_of_items: '1.5' }, options)).toMatch(/positive whole/);
    expect(validateBuyEdit({ ...form, container: 'x'.repeat(201) }, options)).toMatch(/200 characters/);
    expect(validateBuyEdit({ ...form, buy_type: ' ' }, options)).toMatch(/buy type/);
    expect(validateBuyEdit(form, { ...options, hasChanges: false })).toMatch(/at least one change/);
    expect(validateBuyEdit(form, { ...options, completePricing: true, working: false })).toMatch(/before completing/);
    expect(validateBuyEdit({ ...form, appraised_value: '0', bulk_appraised_value: '0' }, { ...options, completePricing: true })).toMatch(/before completing/);
  });

  it('preserves unchanged selections and converts blank optional fields', () => {
    const form = { ...createEditForm(row), number_of_items: '', container: ' ', notes: '' };
    const payload = createBuyEditPayload(row, form, { completePricing: false, working: true, actorLabel: 'Employee' });
    expect(payload).toMatchObject({ number_of_items: null, container: null, notes: null, cash_offer: 60, actor_label: 'Employee', is_in_progress: true });
    expect(payload).not.toHaveProperty('buy_items');
    expect(payload).not.toHaveProperty('complete_pricing');
  });

  it('marks completed pricing without carrying payment or acceptance flags forward', () => {
    const payload = createBuyEditPayload(row, createEditForm(row), { completePricing: true, working: true, actorLabel: null });
    expect(payload).toMatchObject({ complete_pricing: true, is_in_progress: false, cash_ready: false, customer_decision: null, edit_reason: 'Pricing completed; ready for cash/check' });
  });
});
