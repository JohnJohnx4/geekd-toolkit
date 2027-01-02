import { getHeaders, requestJson } from './client';
import type { LootSafeCashEntryRecord } from './types';

export const cashSources = {
  register: 'Register cash',
  buy: 'Buy cash',
  show: 'Show cash',
  coins: 'Safe coin rolls',
} as const;
export type CashSource = keyof typeof cashSources;
export type CashLocation = CashSource | 'external';
export type CountPhase = 'opening' | 'closing';
export type CashCount = {
  cash_source: CashSource;
  phase: CountPhase;
  counted_amount: number;
  expected_amount: number;
  counted_at: string;
  staff_label: string;
};
export type CashTotals = { expected?: number|null; opening: number; closing: number; deposits: number; withdrawals: number };
export type CashLogEntry = Omit<LootSafeCashEntryRecord,'direction'> & {direction:'in' | 'out' | 'internal'};
export type CashDay = {
  pending_value?:number;
  day: string;
  current_day: string;
  opens_at: string;
  closes_at: string;
  totals: Partial<Record<CashSource, CashTotals>>;
  rolls: Record<string, number>;
  entries: CashLogEntry[];
  has_more: boolean;
};

export const fetchCashDay = (day: string | null) => requestJson<CashDay>('rpc/cash_ledger_day', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_day: day }),
});

export const fetchCashCounts = (day: string) => requestJson<CashCount[]>('rpc/cash_count_summary', {
  method:'POST',headers:getHeaders(),body:JSON.stringify({p_day:day}),
});

export const recordCashCount = (id: string, day: string, source: CashSource, phase: CountPhase, quantities: Record<string,number>, notes = '') =>
  requestJson<void>('rpc/save_safe_count', {
    method:'POST',headers:getHeaders(),
    body:JSON.stringify({p_id:id,p_day:day,p_source:source,p_phase:phase,p_quantities:quantities,p_notes:notes}),
  });

export const recordCashMovement = (movement: {
  id: string; from: CashLocation; to: CashLocation; amount: number | null;
  reason: string; notes: string; denomination?: number; rolls?: number;
}) => requestJson<void>('rpc/record_cash_movement', {
  method: 'POST', headers: getHeaders(),
  body: JSON.stringify({
    p_id: movement.id, p_from: movement.from, p_to: movement.to, p_amount: movement.amount,
    p_reason: movement.reason, p_notes: movement.notes,
    p_coin_denomination: movement.denomination, p_coin_rolls: movement.rolls,
  }),
});

export type CountRow = CashCount & {id:string;business_day:string;notes:string|null;quantities:Record<string,number>};
type HistoryPage<T> = {rows:T[];total:number};
export type SafeHistory =
  | (HistoryPage<CountRow> & {counts:true;pending:number;pending_value:number})
  | (HistoryPage<CashLogEntry & {kind:string}> & {counts:false;cash_out:number;cash_in:number;buys:number;buy_paid:number});

export async function fetchSafeHistory(counts:boolean,start:string,end:string,source:string,kind:string,page:number) {
  const result = await requestJson<SafeHistory>('rpc/safe_history',{
    method:'POST',headers:getHeaders(),
    body:JSON.stringify({p_counts:counts,p_start:start||null,p_end:end||null,p_source:source||null,p_kind:counts?null:kind||null,p_page:page}),
  });
  return {...result,counts} as SafeHistory;
}

export const recordSafeRolls = (id:string,incoming:boolean,rolls:Record<string,number>,notes:string) =>
  requestJson<void>('rpc/record_safe_rolls',{
    method:'POST',headers:getHeaders(),
    body:JSON.stringify({p_id:id,p_incoming:incoming,p_rolls:rolls,p_notes:notes}),
  });
