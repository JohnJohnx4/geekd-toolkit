import type { BuyPricingWorksheet } from '../../forms/buyPricingWorksheet';
import { encodeFilter, getHeaders, normalizePhoneNumber, requestJson } from './client';
import type { BuyWorkflowAction, LootBuyLogRecord, LootBuyTransactionRecord, LootStaffProfileRecord } from './types';
import { createLootActivityEvent } from './activity';
import { createOrUpdateLootCustomer } from './customers';

export const fetchLootBuyLog = async () => {
  const rows = new Map<string, LootBuyLogRecord>();
  const pageSize = 250;
  for (let offset = 0; ; offset += pageSize) {
    const page = await requestJson<LootBuyLogRecord[]>(`loot_buy_transaction_summary?select=*&order=submitted_at.desc,id.desc&limit=${pageSize}&offset=${offset}`);
    page.forEach(row => rows.set(row.id, row));
    if (page.length < pageSize) return [...rows.values()];
  }
};

export const fetchLootBuyLogRecord = async (id: string) => {
  const rows = await requestJson<LootBuyLogRecord[]>(
    `loot_buy_transaction_summary?id=eq.${encodeFilter(id)}&select=*&limit=1`
  );

  if (!rows[0]) {
    throw new Error("Buy transaction was created, but could not be loaded.");
  }

  return rows[0];
};

export const updateLootPickupWorkflow = async (
  row: LootBuyLogRecord,
  update: Partial<
    Pick<
      LootBuyTransactionRecord,
      "cash_ready" | "contact_status" | "customer_decision" | "is_in_progress"
    >
  >,
  event: {
    action: string;
    description: string;
    actor_label?: string | null;
  }
) => {
  if (
    update.contact_status === "picked_up" &&
    update.customer_decision === "accepted"
  ) {
    await completeLootBuyPickup(row, { actor_label: event.actor_label });
    return;
  }

  const body: Record<string, unknown> = {
    ...update,
    updated_at: new Date().toISOString(),
  };

  if (update.customer_decision) {
    body.decision_recorded_at = new Date().toISOString();
  }

  await requestJson<LootBuyTransactionRecord[]>(
    `loot_buy_transactions?id=eq.${encodeFilter(row.id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(body),
    }
  );

  await createLootActivityEvent({
    action: event.action,
    description: event.description,
    actor_label: event.actor_label,
    customer_id: row.customer_id,
    buy_transaction_id: row.id,
    metadata: { update },
  });
};

export const completeLootBuyPickup = async (
  row: LootBuyLogRecord,
  input: {
    actor_label?: string | null;
  }
) => {
  await requestJson<void>("rpc/complete_loot_buy_pickup", {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      p_transaction_id: row.id,
      p_actor_label: input.actor_label || null,
    }),
  });
};

export const fetchLootBuyAcceptedBy = async (staffIds: string[]) => {
  if (!staffIds.length) return '';
  const people = await requestJson<Array<Pick<LootStaffProfileRecord, 'id' | 'display_name'>>>(
    `loot_staff_profiles?id=in.(${staffIds.map(encodeFilter).join(',')})&select=id,display_name`
  );
  return staffIds.map((id) => people.find((person) => person.id === id)?.display_name || 'Unknown account').join(', ');
};

export const transitionLootBuy = (id: string, action: BuyWorkflowAction, reason = '', expectedStage?: string) => requestJson<void>('rpc/transition_loot_buy', {
  method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: id, p_action: action, p_reason: reason, p_expected_stage: expectedStage ?? null }),
});

export const assignLootBuyForPricing = async (
  row: LootBuyLogRecord,
  input: {
    staff_profile_id: string | null;
    actor_label: string | null;
  }
) => {
  void input;
  await transitionLootBuy(row.id, 'start', '', 'needs_pricing');
};

export const updateLootBuyPricingProgress = async (
  row: LootBuyLogRecord,
  input: {
    priced_card_count: number;
    pricing_notes: string | null;
    appraised_value?: number;
    cash_offer?: number;
    bulk_appraised_value?: number;
    bulk_cash_offer?: number;
    actor_label: string | null;
  }
) => {
  const updateBody: Record<string, unknown> = {
    priced_card_count: Math.max(0, input.priced_card_count),
    pricing_notes: input.pricing_notes?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  if (typeof input.appraised_value === "number") {
    updateBody.appraised_value = Math.max(0, input.appraised_value);
  }
  if (typeof input.cash_offer === "number") {
    updateBody.cash_offer = Math.max(0, input.cash_offer);
  }
  if (typeof input.bulk_appraised_value === "number") {
    updateBody.bulk_appraised_value = Math.max(0, input.bulk_appraised_value);
  }
  if (typeof input.bulk_cash_offer === "number") {
    updateBody.bulk_cash_offer = Math.max(0, input.bulk_cash_offer);
  }

  await requestJson<LootBuyTransactionRecord[]>(
    `loot_buy_transactions?id=eq.${encodeFilter(row.id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify(updateBody),
    }
  );

  await createLootActivityEvent({
    action: "buy_pricing_progress_updated",
    description: `${input.actor_label || "Employee"} updated pricing progress for ${row.customer_name
      }'s buy`,
    actor_label: input.actor_label,
    customer_id: row.customer_id,
    buy_transaction_id: row.id,
    metadata: {
      before: {
        priced_card_count: row.priced_card_count,
        pricing_notes: row.pricing_notes,
      },
      after: {
        priced_card_count: Math.max(0, input.priced_card_count),
        pricing_notes: input.pricing_notes?.trim() || null,
        appraised_value: updateBody.appraised_value,
        cash_offer: updateBody.cash_offer,
        bulk_appraised_value: updateBody.bulk_appraised_value,
        bulk_cash_offer: updateBody.bulk_cash_offer,
      },
    },
  });
};

export const completeLootBuyPricing = async (
  row: LootBuyLogRecord,
  input: {
    priced_card_count: number;
    pricing_notes: string | null;
    appraised_value: number;
    cash_offer: number;
    bulk_appraised_value: number;
    bulk_cash_offer: number;
    actor_label: string | null;
  }
) => {
  await requestJson<void>('rpc/finish_loot_buy_workspace', {
    method: 'POST', headers: getHeaders(), body: JSON.stringify({ p_transaction_id: row.id, p_values: input }),
  });
};

export const notifyLootBuyCustomerPlaceholder = async (
  row: LootBuyLogRecord,
  input: {
    actor_label: string | null;
  }
) => {
  await requestJson<LootBuyTransactionRecord[]>(
    `loot_buy_transactions?id=eq.${encodeFilter(row.id)}`,
    {
      method: "PATCH",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        contact_status: "contacted_awaiting_pickup",
        updated_at: new Date().toISOString(),
      }),
    }
  );

  await createLootActivityEvent({
    action: "customer_notification_placeholder",
    description: `${input.actor_label || "Employee"} marked ${row.customer_name
      } as notified that their buy is ready`,
    actor_label: input.actor_label,
    customer_id: row.customer_id,
    buy_transaction_id: row.id,
    metadata: {
      notification_channel: "placeholder",
      previous_contact_status: row.contact_status,
    },
  });
};

export const createLootBuyEntry = async (entry: {
  number_of_items?: number | null;
  container?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  customer_id_number?: string | null;
  date: string;
  buy_type: string;
  buy_items?: Array<{ category_id: string; format: "singles" | "sealed" }>;
  staff_profile_id?: string | null;
  notes?: string | null;
  is_in_progress?: boolean;
}) => {
  const customer = await createOrUpdateLootCustomer({
    name: entry.customer_name,
    phone: entry.customer_phone || null,
    government_id_number: entry.customer_id_number || null,
  });

  const rows = await requestJson<LootBuyTransactionRecord[]>(
    "loot_buy_transactions",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        customer_id: customer.id,
        transaction_date: entry.date,
        buy_type: entry.buy_type.trim(),
        number_of_items: entry.number_of_items ?? null,
        container: entry.container?.trim() || null,
        ...(entry.buy_items ? { buy_items: entry.buy_items } : {}),
        notes: entry.notes?.trim() || null,
        is_in_progress: Boolean(entry.is_in_progress),
        intake_completed_at: new Date().toISOString(),
      }),
    }
  );
  const transaction = rows[0];

  if (transaction && entry.staff_profile_id) {
    await requestJson(
      "loot_buy_transaction_staff",
      {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          transaction_id: transaction.id,
          staff_id: entry.staff_profile_id,
          role: "accepted_by",
          sort_order: 0,
        }),
      }
    );
  }

  return {
    ...transaction,
    customer,
  };
};

export const updateLootBuyTransactionWithEvent = async (
  current: LootBuyLogRecord,
  input: {
    number_of_items?: number | null;
    container?: string | null;
    customer_name: string;
    customer_phone: string | null;
    transaction_date: string;
    buy_type: string;
    buy_items?: Array<{ category_id: string; format: "singles" | "sealed" }>;
    appraised_value: number;
    cash_offer: number;
    bulk_appraised_value: number;
    bulk_cash_offer: number;
    notes: string | null;
    is_in_progress: boolean;
    cash_ready: boolean;
    contact_status: LootBuyTransactionRecord["contact_status"];
    customer_decision: LootBuyTransactionRecord["customer_decision"];
    edit_reason: string;
    complete_pricing?: boolean;
    pricing_worksheet?: BuyPricingWorksheet;
    pricing_revision?: number;
    actor_label: string | null;
  }
) => {
  const editReason = input.edit_reason.trim() || "No reason provided";

  const values = {
      p_transaction_id: current.id,
      p_customer_name: input.customer_name,
      p_customer_phone: normalizePhoneNumber(input.customer_phone),
      p_transaction_date: input.transaction_date,
      p_buy_type: input.buy_type,
      ...('number_of_items' in input || 'container' in input ? {
        p_intake_details: {
          ...('number_of_items' in input ? { number_of_items: input.number_of_items } : {}),
          ...('container' in input ? { container: input.container?.trim() || null } : {}),
        }
      } : {}),
      ...(input.buy_items ? { p_buy_items: input.buy_items } : {}),
      p_appraised_value: input.appraised_value,
      p_cash_offer: input.cash_offer,
      p_bulk_appraised_value: input.bulk_appraised_value,
      p_bulk_cash_offer: input.bulk_cash_offer,
      p_notes: input.notes,
      p_is_in_progress: input.is_in_progress,
      p_cash_ready: input.cash_ready,
      p_contact_status: input.contact_status,
      p_customer_decision: input.customer_decision,
      p_edit_reason: editReason,
      ...(input.complete_pricing ? { p_complete_pricing: true } : {}),
      p_actor_label: input.actor_label,
    };

  await requestJson<void>(input.pricing_worksheet ? "rpc/save_loot_buy_workspace" : "rpc/update_loot_buy_transaction_with_event", {
    method: "POST", headers: getHeaders(),
    body: JSON.stringify(input.pricing_worksheet ? { p_values: values, p_worksheet: input.pricing_worksheet, p_expected_revision: input.pricing_revision ?? 0 } : values),
  });
};
