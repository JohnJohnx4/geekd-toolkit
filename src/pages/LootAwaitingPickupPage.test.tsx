import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LootAwaitingPickupPage from "./LootAwaitingPickupPage";
import type { LootBuyLogRecord } from "./reservationSupabase";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), update: vi.fn() }));
vi.mock("../hooks/useEmployeeAuth", () => ({ useEmployeeAuth: () => ({ profile: { display_name: "John" } }) }));
vi.mock("../components/LootPaymentDialog", () => ({ default: () => null }));
vi.mock("../components/BuyWorkflowActions", () => ({ BuyWorkflowActions: ({ onChanged }: { onChanged: () => void }) => <button onClick={onChanged}>Prepare payment</button> }));
vi.mock("../components/BuyActivityHistory", () => ({ BuyActivityHistory: () => null }));
vi.mock("./reservationSupabase", () => ({ fetchLootBuyLog: mocks.fetch, updateLootPickupWorkflow: mocks.update }));

const buy = (id: string, extra: Partial<LootBuyLogRecord> = {}) => ({
  id, customer_name: id, customer_phone: "4075551234", submitted_at: "2026-12-06", transaction_date: "2026-12-06",
  customer_decision: null, contact_status: "not_contacted", cash_ready: false, is_in_progress: false,
  pricing_completed_at: "2026-12-06", total_appraised_value: 100, total_cash_offer: 60,
  ...extra,
});

describe("separate payment and pickup queues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetch.mockResolvedValue([
      buy("Needs funds", { contact_status: "contacted_awaiting_pickup" }),
      buy("Ready customer", { cash_ready: true }),
      buy("Still pricing", { is_in_progress: true }),
      buy("Finalized customer", { customer_decision: "accepted" }),
    ]);
  });

  it("shows only the payment queue and moves a funded buy out after marking it ready", async () => {
    const user = userEvent.setup();
    render(<LootAwaitingPickupPage stage="needs_payment" />);
    expect(await screen.findByText("Needs funds")).toBeInTheDocument();
    expect(screen.queryByText("Ready customer")).not.toBeInTheDocument();
    expect(screen.queryByText("Still pricing")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Picked Up" })).not.toBeInTheDocument();
    mocks.fetch.mockResolvedValue([]);
    await user.click(screen.getByRole("button", { name: "Prepare payment" }));
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("All clear.")).toBeInTheDocument();
  });

  it("shows funded buys in Ready for Pickup, including customers not yet contacted", async () => {
    render(<LootAwaitingPickupPage stage="ready_for_pickup" />);
    expect(await screen.findByText("Ready customer")).toBeInTheDocument();
    expect(screen.queryByText("Needs funds")).not.toBeInTheDocument();
    expect(screen.queryByText("Finalized customer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare payment" })).toBeInTheDocument();
  });
});
