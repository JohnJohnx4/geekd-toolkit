import { getHeaders, requestJson } from './client';
import type { BuyParticipant, LootActivityEventRecord } from './types';

export const ACTIVITY_PAGE_SIZE = 500;

export const fetchLootActivityEvents = (offset = 0) =>
  requestJson<LootActivityEventRecord[]>(
    `loot_activity_event_summary?select=*&order=created_at.desc,id.desc&limit=${ACTIVITY_PAGE_SIZE + 1}&offset=${offset}`
  );

export const BUY_HISTORY_PAGE_SIZE = 30;

export const fetchBuyParticipants = (buyId: string) => requestJson<BuyParticipant[]>('rpc/loot_buy_participants', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: buyId }),
});

export const fetchLootBuyActivityEvents = (buyId: string, customerId?: string, offset = 0) => {
  const query = new URLSearchParams({ select: "*", order: "created_at.desc,id.desc", limit: String(BUY_HISTORY_PAGE_SIZE + 1), offset: String(offset) });
  if (customerId) {
    query.set("or", `(buy_transaction_id.eq.${buyId},and(buy_transaction_id.is.null,customer_id.eq.${customerId}))`);
  } else {
    query.set("buy_transaction_id", `eq.${buyId}`);
  }
  return requestJson<LootActivityEventRecord[]>(`rpc/tracker_buy_history?${query}`,{
    method:'POST',body:JSON.stringify({p_buy:buyId,p_customer:customerId||null})
  });
};

export const createLootActivityEvent = async (event: {
  action: string;
  description: string;
  actor_label?: string | null;
  customer_id?: string | null;
  buy_transaction_id?: string | null;
  metadata?: Record<string, unknown>;
}) => {
  await requestJson("loot_activity_events", {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      action: event.action,
      description: event.description,
      actor_label: event.actor_label || null,
      customer_id: event.customer_id || null,
      buy_transaction_id: event.buy_transaction_id || null,
      metadata: event.metadata ?? {},
    }),
  });
};
