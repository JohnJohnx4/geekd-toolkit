import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BuyActivityHistory } from "./BuyActivityHistory";
import type { LootActivityEventRecord } from "../pages/reservationSupabase";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../pages/reservationSupabase", () => ({ BUY_HISTORY_PAGE_SIZE: 2, fetchLootBuyActivityEvents: mocks.fetch }));
const event = (id: string): LootActivityEventRecord => ({
  id, action: "buy_edited", description: `Action ${id}`, actor_user_id: "employee", actor_label: "John",
  customer_id: "customer", customer_name: "Seller", buy_transaction_id: "buy", card_show_transaction_id: null,
  created_at: "2026-12-08T12:30:45Z", metadata: { before: { cash_offer: 0, government_id_number: "PRIVATE_ID" }, after: { cash_offer: 60, government_id_number: "OTHER_PRIVATE_ID" } },
});

describe("buy activity history", () => {
  beforeEach(() => { mocks.fetch.mockReset().mockResolvedValue([]); });
  it('shows payout, percentage, and net prepared cash changes for a quick adjustment', async () => {
    mocks.fetch.mockResolvedValue([{ ...event('payout'), action: 'buy_payout_adjusted', description: 'Cash payout adjusted',
      metadata: { before: { total_cash_offer: 60.75, payout_percentage: 60.75, cash_prepared: 60.75 },
        after: { total_cash_offer: 60, payout_percentage: 60, cash_prepared: 60 } } }]);
    render(<BuyActivityHistory buyId="buy" />);
    await userEvent.setup().click((await screen.findByText('Cash payout adjusted')).closest('summary')!);
    expect(screen.getByText('cash prepared')).toBeInTheDocument();
    expect(screen.getByText('payout percentage')).toBeInTheDocument();
    expect(screen.getAllByText('60.75 to 60')).toHaveLength(3);
  });
  it("loads related actions, paginates, and hides sensitive values in change details", async () => {
    const user = userEvent.setup();
    mocks.fetch.mockResolvedValueOnce([event("1"), event("2"), event("3")]).mockResolvedValueOnce([event("3")]);
    render(<BuyActivityHistory buyId="buy" customerId="customer" />);
    expect(await screen.findByText("Action 1")).toBeInTheDocument();
    expect(screen.getAllByText("John")).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Buy History - Logs' })).toBeInTheDocument();
    const line = screen.getByText('Action 1').closest('summary')!;
    expect(line).toHaveTextContent('John - Action: Action 1');
    expect(getComputedStyle(line).whiteSpace).toBe('nowrap');
    expect(screen.queryByText("Action 3")).not.toBeInTheDocument();
    expect(screen.queryByText(/PRIVATE_ID/)).not.toBeInTheDocument();
    await user.click(line);
    expect(screen.getAllByText("0 to 60")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Load older actions" }));
    expect(await screen.findByText("Action 3")).toBeInTheDocument();
    expect(mocks.fetch).toHaveBeenLastCalledWith("buy", "customer", 2);
    expect(screen.queryByRole("button", { name: "Load older actions" })).not.toBeInTheDocument();
  });
  it("loads compact history only when opened and supports retry after failure", async () => {
    const user = userEvent.setup();
    mocks.fetch.mockRejectedValueOnce(new Error("History unavailable")).mockResolvedValueOnce([event("1")]);
    render(<BuyActivityHistory buyId="buy" compact />);
    expect(mocks.fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Buy History - Logs" }));
    expect(await screen.findByText("History unavailable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Action 1")).toBeInTheDocument();
  });
  it("refreshes after a saved action and ignores responses from a previous buy", async () => {
    let resolveOld!: (events: LootActivityEventRecord[]) => void;
    mocks.fetch.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValue([event("new")]);
    const { rerender } = render(<BuyActivityHistory buyId="old-buy" />);
    rerender(<BuyActivityHistory buyId="new-buy" revision={1} />);
    expect(await screen.findByText("Action new")).toBeInTheDocument();
    await act(async () => resolveOld([event("old")]));
    expect(screen.queryByText("Action old")).not.toBeInTheDocument();
    mocks.fetch.mockResolvedValue([event("saved")]);
    rerender(<BuyActivityHistory buyId="new-buy" revision={2} />);
    await waitFor(() => expect(screen.getByText("Action saved")).toBeInTheDocument());
  });
});
