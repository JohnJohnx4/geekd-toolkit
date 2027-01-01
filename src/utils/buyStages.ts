import type { LootBuyLogRecord } from "../pages/reservationSupabase";

export type BuyLogSectionId = "needs_pricing" | "in_progress" | "needs_payment" | "ready_for_pickup" | "completed" | "cancelled";
export type BuyHistoryGroup = "needs_pricing" | "in_progress" | "needs_payment" | "completed";

export const buyHistoryGroups: Array<{id: BuyHistoryGroup; title: string; description: string}> = [
  {id:"needs_pricing",title:"Not Started",description:"Waiting for pricing to begin."},
  {id:"in_progress",title:"In Progress",description:"Being counted or priced."},
  {id:"needs_payment",title:"Needs Cash / Contact",description:"Prepare payment, contact the seller, or complete pickup."},
  {id:"completed",title:"Done or Cancelled",description:"Completed or cancelled transactions."},
];

export function buyHistoryGroup(stage: BuyLogSectionId): BuyHistoryGroup {
  if (stage === 'ready_for_pickup') return 'needs_payment';
  if (stage === 'cancelled') return 'completed';
  return stage;
}

export function buyStatusLabel(stage: BuyLogSectionId) {
  if (stage === 'completed') return 'Done';
  if (stage === 'cancelled') return 'Cancelled';
  return buyHistoryGroups.find(group => group.id === buyHistoryGroup(stage))!.title;
}

export const buyLogSections: Array<{ id: BuyLogSectionId; title: string; description: string }> = [
  { id: "needs_pricing", title: "Not Started", description: "Submitted buys waiting for pricing to begin." },
  { id: "in_progress", title: "In Progress", description: "Buys currently being counted or priced." },
  { id: "needs_payment", title: "Needs Cash / Check", description: "Priced buys waiting for cash or a check to be prepared." },
  { id: "ready_for_pickup", title: "Ready for Pickup", description: "Payment is ready; contact the customer and complete pickup." },
  { id: "completed", title: "Completed", description: "Customer paid and purchased cards retained by the store." },
  { id: "cancelled", title: "Cancelled", description: "Sales cancelled; reconcile prepared payment and return the customer's cards." },
];

export function getBuyStage(row: Pick<LootBuyLogRecord, "customer_decision" | "contact_status" | "cash_ready" | "is_in_progress" | "pricing_completed_at" | "total_appraised_value">): BuyLogSectionId {
  if (row.customer_decision === "declined") return "cancelled";
  if (row.contact_status === "picked_up" || row.customer_decision === "accepted") return "completed";
  // A draft market value does not mean pricing has been completed.
  if (row.is_in_progress) return "in_progress";
  if (row.cash_ready) return "ready_for_pickup";
  if (row.pricing_completed_at) return "needs_payment";
  return "needs_pricing";
}
