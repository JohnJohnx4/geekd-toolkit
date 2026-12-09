import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LootBuyLogCard } from "./LootBuyLogCard";
import type { LootBuyLogRecord } from "../pages/reservationSupabase";

vi.mock("./LootBuyPhotos", () => ({ LootBuyPhotos: () => <div>Buy photos</div> }));
vi.mock('./BuyParticipants', () => ({ BuyParticipants: () => null }));

const row = {
  id: "buy", customer_name: "Jeffrey Brewton", customer_phone: "4078489160",
  submitted_at: "2026-12-03T22:55:00", buy_type: "Pokemon - Singles, Pokemon - Sealed Product, One Piece - Singles",
  total_appraised_value: 100, total_cash_offer: 60, contact_status: "not_contacted", photo_urls: [], is_in_progress: true,
} as unknown as LootBuyLogRecord;

describe("buy log reference cards", () => {
  it("shows a compact summary with unique game tags and working edit and contact actions", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onContact = vi.fn().mockResolvedValue(undefined);
    render(<LootBuyLogCard row={row} status="In Progress" staffNames="Ginger" showOffer updatingContact={false} onEdit={onEdit} onContact={onContact} />);
    expect(screen.getByRole("article", { name: "Buy from Jeffrey Brewton" })).toBeInTheDocument();
    expect(screen.getAllByText("Pokemon")).toHaveLength(1);
    expect(screen.getByText("By Ginger")).toBeInTheDocument();
    expect(screen.getByText("$100.00")).toBeInTheDocument();
    expect(screen.getByText("$60.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Work on buy from Jeffrey Brewton" }));
    expect(onEdit).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Actions for Jeffrey Brewton" }));
    await user.click(screen.getByRole("menuitem", { name: "Mark contacted" }));
    expect(onContact).toHaveBeenCalledWith("contacted_awaiting_pickup");
  });

  it("preserves the supervisor offer restriction and hides contact actions for final buys", async () => {
    const user = userEvent.setup();
    render(<LootBuyLogCard row={{ ...row, contact_status: "picked_up" }} status="Completed" staffNames="" showOffer={false} updatingContact={false} onEdit={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Open buy from Jeffrey Brewton" })).toBeInTheDocument();
    expect(screen.queryByText("OFFER")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Actions for Jeffrey Brewton" }));
    expect(screen.queryByRole("menuitem", { name: "Mark contacted" })).not.toBeInTheDocument();
  });
  it("offers Start Buy rather than Edit for unstarted buys, including the action menu", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const onEdit = vi.fn();
    render(<LootBuyLogCard row={{ ...row, is_in_progress: false, total_appraised_value: 0 }} status="Not Started" staffNames="" showOffer updatingContact={false} onEdit={onEdit} onStart={onStart} />);
    expect(screen.queryByRole("button", { name: /Edit buy/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start Buy for Jeffrey Brewton" }));
    expect(onStart).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Actions for Jeffrey Brewton" }));
    expect(screen.queryByRole("menuitem", { name: "Edit buy" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Start Buy" }));
    expect(onStart).toHaveBeenCalledTimes(2);
    expect(onEdit).not.toHaveBeenCalled();
  });
  it.each([false, true])("opens contextual actions during payment/pickup (ready: %s)", (cash_ready) => {
    render(<LootBuyLogCard row={{ ...row, is_in_progress: false, pricing_completed_at: '2026-12-08', cash_ready }} status={cash_ready ? "Ready for Pickup" : "Needs Cash / Check"} staffNames="" showOffer updatingContact={false} onEdit={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Edit|Work on|Start Buy/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open buy from Jeffrey Brewton" })).toBeInTheDocument();
  });
});
