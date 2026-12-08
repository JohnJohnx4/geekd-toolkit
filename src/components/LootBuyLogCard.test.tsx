import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LootBuyLogCard } from "./LootBuyLogCard";
import type { LootBuyLogRecord } from "../pages/reservationSupabase";

vi.mock("./LootBuyPhotos", () => ({ LootBuyPhotos: () => <div>Buy photos</div> }));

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
    render(<LootBuyLogCard row={row} status="Completed" staffNames="" showOffer={false} updatingContact={false} onEdit={vi.fn()} />);
    expect(screen.queryByText("OFFER")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Actions for Jeffrey Brewton" }));
    expect(screen.queryByRole("menuitem", { name: "Mark contacted" })).not.toBeInTheDocument();
  });
});
