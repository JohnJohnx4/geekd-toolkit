import { describe, expect, it } from "vitest";
import { buyLogSections, getBuyStage } from "./buyStages";

const base: Parameters<typeof getBuyStage>[0] = {
  customer_decision: null, contact_status: "not_contacted", cash_ready: false,
  is_in_progress: false, pricing_completed_at: null, total_appraised_value: 0,
};

describe("buy log stages", () => {
  it("orders the six workflow stages", () => {
    expect(buyLogSections.map((section) => section.title)).toEqual(["Not Started", "In Progress", "Needs Cash / Check", "Ready for Pickup", "Completed", "Cancelled"]);
  });
  it("keeps unstarted and actively priced buys separate", () => {
    expect(getBuyStage(base)).toBe("needs_pricing");
    expect(getBuyStage({ ...base, is_in_progress: true, total_appraised_value: 100 })).toBe("in_progress");
  });
  it("waits for payment readiness even after the customer is contacted", () => {
    expect(getBuyStage({ ...base, pricing_completed_at: "2026-12-06", contact_status: "contacted_awaiting_pickup" })).toBe("needs_payment");
    expect(getBuyStage({ ...base, total_appraised_value: 100 })).toBe("needs_pricing");
    expect(getBuyStage({ ...base, cash_ready: true })).toBe("ready_for_pickup");
  });
  it("keeps finalized and declined buys in Completed regardless of stale workflow flags", () => {
    expect(getBuyStage({ ...base, customer_decision: "accepted", cash_ready: true })).toBe("completed");
    expect(getBuyStage({ ...base, customer_decision: "declined", is_in_progress: true })).toBe("cancelled");
    expect(getBuyStage({ ...base, contact_status: "picked_up" })).toBe("completed");
  });
});
