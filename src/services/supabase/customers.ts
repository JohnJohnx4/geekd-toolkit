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
    `loot_customers?phone=eq.${encodeFilter(normalizedPhone)}&select=*&limit=1`
  );

  return rows[0] ?? null;
};

export const findLootCustomer = async (customer: {
  name: string;
  phone: string | null;
}) => {
  const phone = normalizePhoneNumber(customer.phone);

  if (phone) {
    const rows = await requestJson<LootCustomerRecord[]>(
      `loot_customers?phone=eq.${encodeFilter(phone)}&select=*&limit=1`
    );

    if (rows[0]) return rows[0];
  }

  const nameFilter = `name=eq.${encodeFilter(customer.name)}`;
  const phoneFilter = phone
    ? `phone=eq.${encodeFilter(phone)}`
    : "phone=is.null";
  const rows = await requestJson<LootCustomerRecord[]>(
    `loot_customers?${nameFilter}&${phoneFilter}&select=*&limit=1`
  );

  return rows[0] ?? null;
};

export const createOrUpdateLootCustomer = async (customer: {
  name: string;
  phone: string | null;
  government_id_number?: string | null;
}) => {
  const name = customer.name.trim();
  const phone = normalizePhoneNumber(customer.phone);

  if (!name) {
    throw new Error("Customer name is required.");
  }

  const existing = await findLootCustomer({ name, phone });

  if (existing) {
    const shouldUpdate =
      existing.name !== name ||
      existing.phone !== phone ||
      (customer.government_id_number &&
        existing.government_id_number !== customer.government_id_number);

    if (!shouldUpdate) return existing;

    const rows = await requestJson<LootCustomerRecord[]>(
      `loot_customers?id=eq.${encodeFilter(existing.id)}`,
      {
        method: "PATCH",
        headers: getHeaders("return=representation"),
        body: JSON.stringify({
          name,
          phone,
          government_id_number:
            customer.government_id_number ?? existing.government_id_number,
        }),
      }
    );

    return rows[0];
  }

  const rows = await requestJson<LootCustomerRecord[]>("loot_customers", {
    method: "POST",
    headers: getHeaders("return=representation"),
    body: JSON.stringify({
      name,
      phone,
      government_id_number: customer.government_id_number || null,
    }),
  });

  return rows[0];
};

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
