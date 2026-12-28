import { encodeFilter, getHeaders, requestJson } from './client';
import type { BuyApprovalStatus, BuyPaymentSummary, LootCheckEntryRecord, LootSafeCashEntryRecord } from './types';

export const saveAdjustedBuyPayment = (id: string, cash: number, checks: Array<{ check_number: string; amount: number }>, expectedOffer: number, expectedCash: number, returnConfirmed: boolean, complete: boolean, actor: string) =>
  requestJson<void>('rpc/save_adjusted_loot_buy_payment', {
    method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id, p_cash_amount: cash, p_checks: checks,
      p_expected_offer: expectedOffer, p_expected_cash: expectedCash, p_return_confirmed: returnConfirmed, p_complete: complete, p_actor_label: actor }),
  });

export const completeLootBuyPaymentPlan = (buyId: string, cashAmount: number, checks: Array<{ check_number: string; amount: number }>, actorLabel: string) =>
  requestJson<void>("rpc/complete_loot_buy_payment_plan", {
    method: "POST", headers: getHeaders(),
    body: JSON.stringify({ p_transaction_id: buyId, p_cash_amount: cashAmount, p_checks: checks, p_actor_label: actorLabel }),
  });

export const fetchLootCheckEntries = () =>
  requestJson<LootCheckEntryRecord[]>("loot_check_entries?select=*&order=prepared_at.desc&limit=500");

export const fetchLootChecksForBuy = async (buyId: string) => {
  return requestJson<LootCheckEntryRecord[]>(`loot_check_entries?buy_transaction_id=eq.${encodeFilter(buyId)}&select=*&order=prepared_at.asc`);
};

export const prepareLootBuyCheck = (buyId: string, checkNumber: string, amount?: number) =>
  requestJson<string>("rpc/prepare_loot_buy_check", {
    method: "POST", headers: getHeaders(),
    body: JSON.stringify({ p_transaction_id: buyId, p_check_number: checkNumber.trim(), ...(amount === undefined ? {} : { p_amount: amount }) }),
  });

export const authorizeLootBuy = (buyId: string, version: string) => requestJson<void>("rpc/approve_counter_buy", { method: "POST", headers: getHeaders(), body: JSON.stringify({ p_id: buyId, p_version: version }) });

export const fetchBuyApprovalStatus = (buyId: string) => requestJson<BuyApprovalStatus>("rpc/loot_buy_approval_status", { method: "POST", headers: getHeaders(), body: JSON.stringify({ p_transaction_id: buyId }) });

export const fetchLootSafeCashEntries = (buyId?: string, entryId?: string) =>
  requestJson<LootSafeCashEntryRecord[]>(
    `loot_safe_cash_entries?select=*&order=entry_at.desc,created_at.desc&limit=500${buyId ? `&buy_transaction_id=eq.${encodeFilter(buyId)}` : ''}${entryId ? `&id=eq.${encodeFilter(entryId)}` : ''}`
  );

export const fetchLootCashEntryForBuy = async (buyId: string) => {
  const rows = await requestJson<LootSafeCashEntryRecord[]>(
    `loot_safe_cash_entries?buy_transaction_id=eq.${encodeFilter(buyId)}&select=*&limit=1`
  );
  return rows[0] ?? null;
};

export const linkLootBuyCashEntry = (buyId: string, cashEntryId: string) =>
  requestJson<void>("rpc/link_loot_buy_cash_entry", {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({ p_transaction_id: buyId, p_cash_entry_id: cashEntryId }),
  });

export const createLootSafeCashEntry = async (entry: {
  entry_at: string;
  direction: LootSafeCashEntryRecord["direction"];
  amount: number;
  reason: string;
  notes?: string | null;
  staff_label?: string | null;
  buy_transaction_id?: string | null;
}) => {
  const rows = await requestJson<LootSafeCashEntryRecord[]>(
    "loot_safe_cash_entries",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        entry_at: entry.entry_at,
        direction: entry.direction,
        amount: entry.amount,
        reason: entry.reason.trim(),
        notes: entry.notes?.trim() || null,
        staff_label: entry.staff_label?.trim() || null,
        buy_transaction_id: entry.buy_transaction_id || null,
      }),
    }
  );

  return rows[0];
};

export const deleteLootSafeCashEntry = async (id: string) => {
  await requestJson<void>(`loot_safe_cash_entries?id=eq.${encodeFilter(id)}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
};

export const fetchBuyPaymentSummary = (id: string) => requestJson<BuyPaymentSummary>('rpc/loot_buy_payment_summary', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id }),
});

export const prepareBuyPayment = (id: string, cash: number, checks: Array<{ check_number: string; amount: number }>, actor: string) => requestJson<void>('rpc/prepare_loot_buy_payment_plan', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id, p_cash_amount: cash, p_checks: checks, p_actor_label: actor }),
});

export const returnBuyPayment = (id: string, reason: string) => requestJson<void>('rpc/return_loot_buy_payment', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id, p_reason: reason }),
});

export const retainCollectedBuyPayment = (id: string, reason: string) => requestJson<void>('rpc/finalize_loot_buy_correction', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id, p_reason: reason }),
});
