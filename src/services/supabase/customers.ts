import { encodeFilter, getHeaders, normalizePhoneNumber, requestJson } from './client';
import type { CustomerBuySubmissionRecord, CustomerInterestSubmissionRecord, CustomerPortalData, LootCustomerRecord, LootCustomerSummaryRecord } from './types';

export const fetchCustomerPortal = () => requestJson<CustomerPortalData>("rpc/customer_buy_portal", { method: "POST", headers: getHeaders(), body: "{}" });

export const linkLootCustomerAccount = (customerId: string, email: string) => requestJson<void>("rpc/link_loot_customer_account", { method: "POST", headers: getHeaders(), body: JSON.stringify({ p_customer_id: customerId, p_email: email.trim() }) });

export const fetchLootCustomerSummary = async () => {
  const customers = new Map<string, LootCustomerSummaryRecord>();
  for (let offset = 0; ; offset += 250) {
    const rows = await requestJson<LootCustomerSummaryRecord[]>(
      `loot_customer_summary?select=*&order=updated_at.desc,name.asc,id.asc&limit=250&offset=${offset}`
    );
    rows.forEach(row => customers.set(row.id, row));
    if (rows.length < 250) return [...customers.values()];
  }
};

export const fetchLootCustomerByPhone = async (phone: string) => {
  const normalizedPhone = normalizePhoneNumber(phone);

  if (!normalizedPhone) {
    throw new Error("Enter a 10 digit phone number.");
  }

  const rows = await requestJson<LootCustomerRecord[]>(
    `loot_customers?phone=eq.${encodeFilter(normalizedPhone)}&select=id,name,phone,notes,created_at,updated_at&limit=1`
  );

  return rows[0] ?? null;
};

export const revealLootCustomerId = (id: string) => requestJson<string | null>('rpc/reveal_customer_id', {
  method:'POST',headers:getHeaders(),body:JSON.stringify({p_customer_id:id}),
});

export const updateLootCustomerWithEvent = async (
  current: LootCustomerSummaryRecord,
  input: {
    name: string;
    phone: string | null;
    government_id_number: string | null;
    notes: string | null;
    actor_label: string | null;
  }
) => {
  await requestJson<void>("rpc/update_loot_customer_with_event", {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      p_customer_id: current.id,
      p_name: input.name,
      p_phone: normalizePhoneNumber(input.phone),
      p_government_id_number: input.government_id_number,
      p_notes: input.notes,
      p_actor_label: input.actor_label,
    }),
  });
};

export const createCustomerBuySubmission = async (submission: {
  customer_name: string;
  phone: string;
  buy_categories: string[];
  description: string;
  government_id_type?: string | null;
  government_id_issuing_state?: string | null;
  government_id_number?: string | null;
  consent_to_store_id?: boolean;
  notes?: string | null;
}) => {
  const rows = await requestJson<CustomerBuySubmissionRecord[]>(
    "loot_customer_buy_submissions",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        ...submission,
        phone: normalizePhoneNumber(submission.phone) ?? "",
      }),
    }
  );

  return rows[0];
};

export const createCustomerInterestSubmission = async (submission: {
  customer_name: string;
  email: string;
  phone?: string | null;
  description: string;
  notes?: string | null;
}) => {
  const rows = await requestJson<CustomerInterestSubmissionRecord[]>(
    "loot_customer_interest_submissions",
    {
      method: "POST",
      headers: getHeaders("return=representation"),
      body: JSON.stringify({
        ...submission,
        phone: normalizePhoneNumber(submission.phone) ?? null,
      }),
    }
  );

  return rows[0];
};
