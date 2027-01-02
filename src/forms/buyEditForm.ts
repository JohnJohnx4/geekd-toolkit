import {
  type LootBuyLogRecord
} from "../pages/reservationSupabase";
import { cleanPhone, formatMoney, formatPhone, getContactLabel, getDecisionLabel, toNumber } from '../utils/buyFormatting';
import type { SavedBuyGameSelection } from "../utils/buyTypes";
import { isValidBuyItemCount } from '../utils/buyItemCount';
import { savedLots, validLots, type BulkLot } from '../utils/bulkPricing';

export function validateBuyEdit(form: BuyEditForm, options: {
  completePricing: boolean;
  working: boolean;
  hasChanges: boolean;
}): string | null {
  if (!validLots(form.bulk_lots ?? [])) return 'Enter a whole card count and a positive price with up to five decimal places for each bulk lot.';
  if ([form.appraised_value, form.cash_offer, form.bulk_appraised_value, form.bulk_cash_offer].some(value =>
    !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 9999999999.99 || Math.abs(Math.round(Number(value)*100)-Number(value)*100)>0.0001
  )) return 'Use positive dollar amounts with up to two decimal places.';
  if (!isValidBuyItemCount(form.number_of_items) || form.container.trim().length > 200) {
    return 'Enter a positive whole number of items and a container description of 200 characters or fewer.';
  }
  if (!form.buy_type.trim()) return 'Select at least one buy type.';
  if (options.completePricing && (!options.working || toNumber(form.appraised_value) + toNumber(form.bulk_appraised_value) <= 0 || toNumber(form.cash_offer) + toNumber(form.bulk_cash_offer) <= 0)) {
    return 'Enter market value and offer totals before completing pricing.';
  }
  if (!options.completePricing && !options.hasChanges) return 'Make at least one change before saving this buy.';
  return null;
}

export function createBuyEditPayload(row: LootBuyLogRecord, form: BuyEditForm, options: {
  completePricing: boolean;
  working: boolean;
  actorLabel: string | null;
  managerChecked?: boolean;
}) {
  return {
    highest_card_price: form.highest_card_price ? Number(form.highest_card_price) : null,
    ...(options.completePricing && options.managerChecked ? {manager_checked:true} : {}),
    customer_name: form.customer_name,
    customer_phone: form.customer_phone || null,
    transaction_date: form.transaction_date,
    buy_type: form.buy_type,
    number_of_items: form.number_of_items.trim() ? Number(form.number_of_items) : null,
    container: form.container.trim() || null,
    ...(JSON.stringify(form.buy_items) !== JSON.stringify(row.buy_items || []) ? { buy_items: form.buy_items } : {}),
    appraised_value: toNumber(form.appraised_value),
    cash_offer: toNumber(form.cash_offer),
    bulk_appraised_value: toNumber(form.bulk_appraised_value),
    bulk_cash_offer: toNumber(form.bulk_cash_offer),
    bulk_lots: savedLots(form.bulk_lots),
    notes: form.notes || null,
    is_in_progress: options.completePricing ? false : form.is_in_progress,
    cash_ready: options.completePricing ? false : form.cash_ready,
    contact_status: form.contact_status,
    customer_decision: options.completePricing ? null : form.customer_decision || null,
    edit_reason: options.completePricing ? 'Pricing completed; ready for cash/check' : options.working ? 'Buy progress updated' : form.edit_reason,
    ...(options.completePricing ? { complete_pricing: true } : {}),
    actor_label: options.actorLabel,
  };
}

export type BuyEditForm = {
  highest_card_price: string;
  number_of_items: string;
  container: string;
  buy_items: SavedBuyGameSelection[];
  customer_name: string;
  customer_phone: string;
  transaction_date: string;
  buy_type: string;
  appraised_value: string;
  cash_offer: string;
  bulk_appraised_value: string;
  bulk_cash_offer: string;
  bulk_lots?: BulkLot[] | null;
  notes: string;
  is_in_progress: boolean;
  cash_ready: boolean;
  contact_status: LootBuyLogRecord["contact_status"];
  customer_decision: LootBuyLogRecord["customer_decision"] | "";
  edit_reason: string;
};

export type ChangeSummaryItem = {
  field: string;
  before: string;
  after: string;
};

export const createEditForm = (row: LootBuyLogRecord): BuyEditForm => ({
  highest_card_price: String(row.highest_card_price ?? ''),
  number_of_items: row.number_of_items == null ? '' : String(row.number_of_items),
  container: row.container || '',
  buy_items: row.buy_items || [],
  customer_name: row.customer_name || "",
  customer_phone: cleanPhone(row.customer_phone || ""),
  transaction_date: row.transaction_date || new Date().toISOString().slice(0, 10),
  buy_type: row.buy_type || "",
  appraised_value: String(toNumber(row.appraised_value)),
  cash_offer: String(toNumber(row.cash_offer)),
  bulk_appraised_value: String(toNumber(row.bulk_appraised_value)),
  bulk_cash_offer: String(toNumber(row.bulk_cash_offer)),
  bulk_lots: row.bulk_lots ?? null,
  notes: row.notes || "",
  is_in_progress: row.is_in_progress,
  cash_ready: row.cash_ready,
  contact_status: row.contact_status,
  customer_decision: row.customer_decision || "",
  edit_reason: "",
});

export const normalizeFormForCompare = (form: BuyEditForm) => ({
  ...form,
  customer_name: form.customer_name.trim(),
  customer_phone: form.customer_phone.replace(/\D/g, ""),
  buy_type: form.buy_type.trim(),
  number_of_items: form.number_of_items.trim() ? String(Number(form.number_of_items)) : '',
  container: form.container.trim(),
  appraised_value: String(toNumber(form.appraised_value)),
  cash_offer: String(toNumber(form.cash_offer)),
  bulk_appraised_value: String(toNumber(form.bulk_appraised_value)),
  bulk_cash_offer: String(toNumber(form.bulk_cash_offer)),
  bulk_lots: savedLots(form.bulk_lots),
  notes: form.notes.trim(),
  edit_reason: form.edit_reason.trim(),
});

export const areFormsEqual = (left: BuyEditForm, right: BuyEditForm) =>
  JSON.stringify(normalizeFormForCompare(left)) ===
  JSON.stringify(normalizeFormForCompare(right));

export const getChangeSummary = (
  original: LootBuyLogRecord,
  form: BuyEditForm
): ChangeSummaryItem[] => {
  const originalForm = createEditForm(original);
  const normalizedOriginal = normalizeFormForCompare(originalForm);
  const normalizedForm = normalizeFormForCompare(form);
  const changes: ChangeSummaryItem[] = [];

  const addTextChange = (key: keyof BuyEditForm, field: string) => {
    if (key === "edit_reason") return;
    if (normalizedOriginal[key] === normalizedForm[key]) return;

    changes.push({
      field,
      before:
        key === "customer_phone"
          ? formatPhone(String(originalForm[key] || ""))
          : String(originalForm[key] || "Blank"),
      after:
        key === "customer_phone"
          ? formatPhone(String(form[key] || ""))
          : String(form[key] || "Blank"),
    });
  };

  addTextChange("customer_name", "Customer name");
  addTextChange("customer_phone", "Phone");
  addTextChange("transaction_date", "Transaction date");
  addTextChange("buy_type", "Buy Type");
  addTextChange('number_of_items', 'Number of items');
  addTextChange('container', 'Container');
  if (normalizedOriginal.buy_type === normalizedForm.buy_type && JSON.stringify(originalForm.buy_items) !== JSON.stringify(form.buy_items)) {
    changes.push({ field: 'Buy Type', before: `${originalForm.buy_type || 'Unspecified'} (previous selections)`, after: form.buy_type });
  }

  if (normalizedOriginal.appraised_value !== normalizedForm.appraised_value) {
    changes.push({
      field: "Market value total",
      before: formatMoney(originalForm.appraised_value),
      after: formatMoney(form.appraised_value),
    });
  }

  if (normalizedOriginal.cash_offer !== normalizedForm.cash_offer) {
    changes.push({
      field: "Priced offer amount",
      before: formatMoney(originalForm.cash_offer),
      after: formatMoney(form.cash_offer),
    });
  }

  if (
    normalizedOriginal.bulk_appraised_value !==
    normalizedForm.bulk_appraised_value
  ) {
    changes.push({
      field: "Bulk market value",
      before: formatMoney(originalForm.bulk_appraised_value),
      after: formatMoney(form.bulk_appraised_value),
    });
  }

  if (normalizedOriginal.bulk_cash_offer !== normalizedForm.bulk_cash_offer) {
    changes.push({
      field: "Bulk offer amount",
      before: formatMoney(originalForm.bulk_cash_offer),
      after: formatMoney(form.bulk_cash_offer),
    });
  }

  const describeLots = (lots?: BulkLot[] | null) => lots?.map(lot =>
    [lot.game, lot.count + ' at $' + lot.price].filter(Boolean).join(': ')).join('; ') || 'None';
  const before = describeLots(normalizedOriginal.bulk_lots);
  const after = describeLots(normalizedForm.bulk_lots);
  if (before !== after) changes.push({field:'Bulk lots', before, after});
  addTextChange("notes", "Notes");
  addTextChange("highest_card_price", "Highest individual card price");

  if (originalForm.is_in_progress !== form.is_in_progress) {
    changes.push({
      field: "In progress",
      before: originalForm.is_in_progress ? "Yes" : "No",
      after: form.is_in_progress ? "Yes" : "No",
    });
  }

  if (originalForm.cash_ready !== form.cash_ready) {
    changes.push({
      field: "Cash ready",
      before: originalForm.cash_ready ? "Yes" : "No",
      after: form.cash_ready ? "Yes" : "No",
    });
  }

  if (originalForm.contact_status !== form.contact_status) {
    changes.push({
      field: "Contact status",
      before: getContactLabel(originalForm.contact_status),
      after: getContactLabel(form.contact_status),
    });
  }

  if (originalForm.customer_decision !== form.customer_decision) {
    changes.push({
      field: "Customer decision",
      before: getDecisionLabel(original.customer_decision),
      after: getDecisionLabel(form.customer_decision || null),
    });
  }

  return changes;
};
