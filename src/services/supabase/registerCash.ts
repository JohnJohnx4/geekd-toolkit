import { getHeaders, requestJson } from './client';
import type { DenominationCounts } from '../../utils/registerCash';

export type RegisterPhase = 'opening' | 'closing';
export type TillCount = {
  counts: DenominationCounts; kept?: DenominationCounts;
  counted_cents: number; coins_cents: number;
  expected_cents?: number; matches?: boolean; retained_cents?: number; drop_cents?: number;
};
export type RegisterCashSession = {
  safe_rolls?: {id:string;counts:DenominationCounts;counted_cents:number;expected_cents:number} | null;
  buy_cash?: {counts:DenominationCounts; counted_cents:number; expected_cents:number} | null;
  id: string; business_day: string; phase: RegisterPhase; tills: TillCount[];
  counted_cents: number; safe_drop_cents: number; notes: string | null;
  recorded_at: string; staff_label: string;
  bank_deposited_at: string | null; bank_staff_label: string | null; bank_reference: string | null;
};
export type RegisterWorkspace = {
  buy_expected_cents: number;
  day: string; previous_close: RegisterCashSession | null; sessions: RegisterCashSession[];
  pending: RegisterCashSession[]; can_deposit: boolean;
};

const rpc = <T>(name: string, body: object = {}) => requestJson<T>('rpc/'+name, {
  method:'POST',headers:getHeaders(),body:JSON.stringify(body),
});
export const fetchRegisterWorkspace = () => rpc<RegisterWorkspace>('register_cash_workspace');
export const finishRegisterSession = (id: string, day: string, phase: RegisterPhase, tills: { counts: DenominationCounts; kept?: DenominationCounts }[], notes: string, buy: DenominationCounts | undefined, rolls:DenominationCounts) =>
  rpc<void>('finish_register_cash_session',{p_id:id,p_day:day,p_phase:phase,p_tills:tills,p_notes:notes,p_buy:buy??null,p_rolls:rolls});
export const depositRegisterDrop = (id: string, reference: string) => rpc<void>('deposit_register_safe_drop',{p_session:id,p_reference:reference});
export const depositRegisterBatch = (ids:string[], reference:string) =>
  rpc<void>('deposit_register_batch',{p_sessions:ids,p_reference:reference});
