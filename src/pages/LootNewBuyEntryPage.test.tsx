import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LootNewBuyEntryPage from "./LootNewBuyEntryPage";
const mocks = vi.hoisted(() => ({ create: vi.fn(), photos: vi.fn(), summary: vi.fn(), navigate: vi.fn(), assign: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("../hooks/useEmployeeAuth", () => ({ useEmployeeAuth: () => ({ profile: null }) }));
vi.mock("../components/LootBuyPhotos", () => ({ BuyPhotoInput: () => null }));
vi.mock("./reservationSupabase", () => ({
  createLootBuyEntry: mocks.create, saveLootBuyPhotos: mocks.photos, fetchLootBuyLogRecord: mocks.summary,
  assignLootBuyForPricing: mocks.assign,
  fetchActiveLootBuyCategories: vi.fn().mockResolvedValue([
    { id: "pokemon", name: "Pokemon", is_active: true, is_buying: true },
    { id: "magic", name: "Magic: The Gathering", is_active: true, is_buying: true },
  ]),
}));

describe("buy intake product selection", () => {
  it('submits item count and container as fields rather than putting the quantity in notes', async () => {
    mocks.create.mockResolvedValue({ id: 'new-buy' }); mocks.photos.mockResolvedValue(undefined); mocks.summary.mockResolvedValue({ id: 'new-buy' });
    const user = userEvent.setup(); render(<LootNewBuyEntryPage />);
    await user.click(await screen.findByRole('button', { name: 'New seller' }));
    await user.click(screen.getByLabelText(/Customer name/)); await user.paste('Test Seller');
    await user.click(screen.getByLabelText(/Customer phone number/)); await user.paste('4075551234');
    await user.click(screen.getByRole('combobox', { name: /Buy Type/ }));
    await user.click(screen.getByRole('option', { name: 'Pokemon - Singles' })); await user.keyboard('{Escape}');
    await user.click(screen.getByLabelText('Number of items')); await user.paste('12');
    await user.click(screen.getByLabelText('Container')); await user.paste('Blue binder');
    await user.click(screen.getByRole('button', { name: 'Save buy entry' }));
    expect(await screen.findByText('Buy entry saved')).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ number_of_items: 12, container: 'Blue binder' }));
    expect(mocks.create.mock.calls[0][0].notes).not.toContain('Estimated card count');
    await user.click(screen.getByRole('button', { name: 'Start pricing this buy' }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-buy' }), expect.any(Object)));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/loot-tracker/BuyLog/InProgress', search: { buyId: 'new-buy' } });
  }, 15000);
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
