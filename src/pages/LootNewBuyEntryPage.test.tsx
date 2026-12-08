import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LootNewBuyEntryPage from "./LootNewBuyEntryPage";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("../hooks/useEmployeeAuth", () => ({ useEmployeeAuth: () => ({ profile: null }) }));
vi.mock("../components/LootBuyPhotos", () => ({ BuyPhotoInput: () => null }));
vi.mock("./reservationSupabase", () => ({
  fetchActiveLootBuyCategories: vi.fn().mockResolvedValue([
    { id: "pokemon", name: "Pokemon", is_active: true, is_buying: true },
    { id: "magic", name: "Magic: The Gathering", is_active: true, is_buying: true },
  ]),
}));

describe("buy intake product selection", () => {
  it("uses two product columns with full-width game headings", async () => {
    const user = userEvent.setup();
    render(<LootNewBuyEntryPage />);
    await user.click(await screen.findByRole("button", { name: "New seller" }));
    const select = await screen.findByRole("combobox", { name: /Buy Type/ });
    await user.click(select);
    const menu = screen.getByRole("listbox");
    expect(getComputedStyle(menu).display).toBe("grid");
    expect(getComputedStyle(menu).gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(getComputedStyle(screen.getByText("Pokemon")).gridColumn.replace(/\s/g, "")).toBe("1/-1");
    await user.click(screen.getByRole("option", { name: "Pokemon - Singles" }));
    await user.click(screen.getByRole("option", { name: "Magic: The Gathering - Sealed Product" }));
    expect(screen.getByRole("option", { name: "Pokemon - Singles" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: "Magic: The Gathering - Sealed Product" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    expect(select).toHaveTextContent("Pokemon - Singles, Magic: The Gathering - Sealed Product");
  });

  it("preserves keyboard selection across the two columns", async () => {
    const user = userEvent.setup();
    render(<LootNewBuyEntryPage />);
    await user.click(await screen.findByRole("button", { name: "New seller" }));
    await user.click(await screen.findByRole("combobox", { name: /Buy Type/ }));
    const first = screen.getByRole("option", { name: "Pokemon - Singles" });
    first.focus();
    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: "Pokemon - Sealed Product" })).toHaveAttribute("aria-selected", "true");
  });
});
