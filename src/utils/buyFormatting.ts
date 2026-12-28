import {
  type LootBuyLogRecord
} from "../pages/reservationSupabase";

export const moneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export const toNumber = (value: number | string | null | undefined) =>
  Number(value ?? 0) || 0;

export const formatMoney = (value: number | string | null | undefined) =>
  moneyFormatter.format(toNumber(value));

export const formatDate = (value: string | null | undefined) =>
  value ? dateFormatter.format(new Date(value)) : "Not set";

export const formatPhone = (value: string | null) => {
  const digits = value?.replace(/\D/g, "").slice(0, 10) ?? "";

  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  return value || "No phone";
};

export const cleanPhone = (value: string) => value.replace(/\D/g, "").slice(0, 10);

export const formatPhoneInput = (value: string) => {
  const digits = cleanPhone(value.replace(/^\+?1(?=\D*\d(?:\D*\d){9}$)/, ''));
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
};

export const getContactLabel = (status: LootBuyLogRecord["contact_status"]) => {
  switch (status) {
    case "contacted_awaiting_pickup":
      return "Awaiting pickup";
    case "no_answer":
      return "No answer";
    case "picked_up":
      return "Picked up";
    case "not_contacted":
    default:
      return "Not contacted";
  }
};

export const getDecisionLabel = (decision: LootBuyLogRecord["customer_decision"]) => {
  if (decision === "accepted") return "Accepted";
  if (decision === "declined") return "Declined";
  return "Pending";
};
