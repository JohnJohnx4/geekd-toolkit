import type { LootActivityEventRecord } from "../pages/reservationSupabase";

const visibleValues = new Set([
  "name", "title", "buy_type", "status", "role", "quantity", "amount", "direction",
  "appraised_value", "cash_offer", "bulk_appraised_value", "bulk_cash_offer", "total_appraised_value",
  "total_cash_offer", "payout_percentage", "store_margin", "priced_card_count", "cash_ready",
  "is_in_progress", "contact_status", "customer_decision", "transaction_date", "is_active",
  "number_of_items", "container", "cash_prepared",
]);
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const display = (value: unknown) => value === null || value === undefined || value === "" ? "Not set" : typeof value === "boolean" ? value ? "Yes" : "No" : String(value).replace(/_/g, " ");

export function getActivityChanges(event: LootActivityEventRecord) {
  const before = object(event.metadata.before);
  const after = object(event.metadata.after);
  const fields = Array.isArray(event.metadata.changed_fields)
    ? event.metadata.changed_fields.filter((field): field is string => typeof field === "string")
    : [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]));
  return fields.filter((field) => !["updated_at", "created_at", "customer_lookup"].includes(field)).map((field) => ({
    field,
    label: field.replace(/_/g, " "),
    before: visibleValues.has(field) ? display(before[field]) : "Not displayed",
    after: visibleValues.has(field) ? display(after[field]) : "Updated",
  }));
}
