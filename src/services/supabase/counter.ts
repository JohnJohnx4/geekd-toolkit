import { requestJson } from './client';
import type { BuyGameSelection } from '../../utils/buyTypes';

export type TabletGame = { id: string; name: string; logo_path: string | null };
export type CounterSubmission = {
  id: string; customer_name: string; phone: string; description: string;
  buy_items: BuyGameSelection[]; created_at: string;
};
export type DeskBuy = {
  id: string; name: string; buy_type: string; submitted_at: string;
};
export type DeskReview = DeskBuy & {
  card_review_note: string | null; total_cash_offer: number; total_appraised_value: number; updated_at: string;
};
export type BuyDesk = {
  held?:number;oldest?:DeskBuy[];
  periods?:{today:number;transactions:number;week:number;month:number;average:number|null};
  can_price: boolean; can_approve: boolean; threshold: number;
  submitted: number; waiting: number; pricing: number; ready: number; funding: number;
  queue: DeskBuy[]; mine: DeskBuy[]; reviews: DeskReview[];
  exceptions: Array<Pick<DeskReview, 'id'|'name'|'buy_type'|'total_cash_offer'|'total_appraised_value'> & {reason: string; paid_on: string}>;
  report: null | { count: number; paid: number; market: number; daily: Array<{day: string; count: number; total: number}> };
};

const rpc = <T>(name: string, args: object = {}) =>
  requestJson<T>('rpc/' + name, { method: 'POST', body: JSON.stringify(args) });

export const issueTabletCode = () => rpc<string>('issue_buy_tablet_code');
export const pairTablet = (code: string) => rpc<string>('pair_buy_tablet', { p_code: code });
export const tabletGames = (token: string) => rpc<TabletGame[]>('buy_tablet_games', { p_token: token });
export type TabletSeller = {status:'new' | 'ambiguous' | 'open'} | {status:'existing'; display_name:string};
export const lookupTabletSeller = (token: string, id: string, phone: string) =>
  rpc<TabletSeller>('lookup_tablet_seller', {p_token:token, p_id:id, p_phone:phone});
export const submitTablet = (token: string, id: string, name: string, phone: string, items: BuyGameSelection[]) =>
  rpc<void>('submit_tablet_seller', { p_token: token, p_id: id, p_name: name.trim(), p_phone: phone, p_items: items });
export const pendingSubmissions = () => requestJson<CounterSubmission[]>(
  'loot_customer_buy_submissions?tablet_id=not.is.null&status=eq.submitted&select=id,customer_name,phone,description,buy_items,created_at&order=created_at.asc,id.asc'
);
export const dismissSubmission = (id: string) => rpc<void>('dismiss_buy_submission', { p_id: id });
export const fetchBuyDesk = (days: number) => rpc<BuyDesk>('buy_desk', { p_days: days });
export const startNextBuy = () => rpc<string>('start_next_counter_buy');

export { intakeRequestId } from '../../utils/intakeRequestId';

export function counterError(cause: unknown, fallback: string) {
  if (!(cause instanceof Error) || cause instanceof TypeError) return fallback;
  try {
    const data = JSON.parse(cause.message);
    return data.code === 'P0001' && data.message ? String(data.message) : fallback;
  } catch {
    return cause.message || fallback;
  }
}
