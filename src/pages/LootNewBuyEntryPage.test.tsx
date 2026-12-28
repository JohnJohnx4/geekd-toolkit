import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LootNewBuyEntryPage from "./LootNewBuyEntryPage";
const mocks = vi.hoisted(() => ({ create: vi.fn(), photos: vi.fn(), summary: vi.fn(), navigate: vi.fn(), assign: vi.fn(), lookup: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("../hooks/useEmployeeAuth", () => ({ useEmployeeAuth: () => ({ profile: { role:'card_supervisor',is_active:true } }) }));
vi.mock("../components/CounterInbox", () => ({ CounterInbox: () => null }));
vi.mock("../components/LootBuyPhotos", () => ({ BuyPhotoInput: () => null }));
vi.mock("./reservationSupabase", () => ({
  createLootBuyEntry: mocks.create, saveLootBuyPhotos: mocks.photos, fetchLootBuyLogRecord: mocks.summary,
  assignLootBuyForPricing: mocks.assign,
  fetchLootCustomerByPhone: mocks.lookup,
  fetchActiveLootBuyCategories: vi.fn().mockResolvedValue([
    { id: "pokemon", name: "Pokemon", is_active: true, is_buying: true },
    { id: "magic", name: "Magic: The Gathering", is_active: true, is_buying: true },
  ]),
}));

describe("buy intake product selection", () => {
  beforeEach(()=>{vi.clearAllMocks();mocks.lookup.mockResolvedValue(null);mocks.create.mockResolvedValue({id:'new-buy'});mocks.photos.mockResolvedValue(undefined);mocks.summary.mockResolvedValue({id:'new-buy'});});
  it('autofills an existing customer from their phone number and requires supervisor verification',async()=>{
    mocks.lookup.mockResolvedValue({id:'customer',name:'Existing Seller',phone:'2025550123',government_id_number:'DL123'});
    const user=userEvent.setup();render(<LootNewBuyEntryPage/>);
    await user.type(await screen.findByLabelText('Phone number'),'2025550123');await user.click(screen.getByRole('button',{name:'Search'}));
    expect(await screen.findByLabelText(/Customer name/)).toHaveValue('Existing Seller');expect(screen.getByLabelText("Driver's license or ID number")).toHaveValue('DL123');
    await user.click(screen.getByRole('combobox',{name:/Buy Type/}));await user.click(screen.getByRole('option',{name:'Pokemon - Singles'}));await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button',{name:'Submit customer details'}));expect(screen.getByRole('button',{name:'Confirm intake and queue'})).toBeDisabled();expect(mocks.create).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('I verified the customer details and received the cards.'));await user.click(screen.getByRole('button',{name:'Confirm intake and queue'}));
    await screen.findByText('Buy entry saved');expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({customer_name:'Existing Seller',customer_phone:'2025550123',customer_id_number:'DL123'}));
  });
  it('offers new-customer registration when a phone lookup has no match',async()=>{
    const user=userEvent.setup();render(<LootNewBuyEntryPage/>);await user.type(await screen.findByLabelText('Phone number'),'2025550123');await user.click(screen.getByRole('button',{name:'Search'}));
    await user.click(await screen.findByRole('button',{name:'Create new seller'}));
    expect(await screen.findByLabelText(/Customer phone number/)).toHaveValue('(202) 555-0123');expect(screen.getByLabelText(/Customer name/)).toHaveValue('');expect(mocks.create).not.toHaveBeenCalled();
  });
  it('reports lookup failures without creating a customer or buy',async()=>{
    mocks.lookup.mockRejectedValue(new Error('Lookup unavailable'));const user=userEvent.setup();render(<LootNewBuyEntryPage/>);
    await user.type(await screen.findByLabelText('Phone number'),'2025550123');await user.click(screen.getByRole('button',{name:'Search'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Lookup unavailable');expect(mocks.create).not.toHaveBeenCalled();
  });
  it('retries failed photo saving using the existing buy ID, not a second buy',async()=>{
    mocks.photos.mockRejectedValueOnce(new Error('Photo upload failed'));
    const user=userEvent.setup();render(<LootNewBuyEntryPage/>);await user.click(await screen.findByRole('button',{name:'New seller'}));
    await user.type(screen.getByLabelText(/Customer name/),'Retry Seller');await user.type(screen.getByLabelText(/Customer phone number/),'2025550123');
    await user.click(screen.getByRole('combobox',{name:/Buy Type/}));await user.click(screen.getByRole('option',{name:'Pokemon - Singles'}));await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button',{name:'Submit customer details'}));await user.click(screen.getByLabelText('I verified the customer details and received the cards.'));await user.click(screen.getByRole('button',{name:'Confirm intake and queue'}));
    await screen.findAllByText('Photo upload failed');await user.click(screen.getByRole('button',{name:'Retry photo save'}));
    await screen.findByText('Buy entry saved');expect(mocks.create).toHaveBeenCalledOnce();expect(mocks.photos).toHaveBeenCalledTimes(2);expect(mocks.photos.mock.calls.every(call=>call[0]==='new-buy')).toBe(true);
  });
  it('saves intake without a card count and preserves the container', async () => {
    mocks.create.mockResolvedValue({ id: 'new-buy' }); mocks.photos.mockResolvedValue(undefined); mocks.summary.mockResolvedValue({ id: 'new-buy' });
    const user = userEvent.setup(); render(<LootNewBuyEntryPage />);
    await user.click(await screen.findByRole('button', { name: 'New seller' }));
    await user.click(screen.getByLabelText(/Customer name/)); await user.paste('Test Seller');
    await user.click(screen.getByLabelText(/Customer phone number/)); await user.paste('4075551234');
    await user.click(screen.getByRole('combobox', { name: /Buy Type/ }));
    await user.click(screen.getByRole('option', { name: 'Pokemon - Singles' })); await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('Number of items')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Container')); await user.paste('Blue binder');
    await user.click(screen.getByRole('button', { name: 'Submit customer details' }));
    expect(mocks.create).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('I verified the customer details and received the cards.'));
    await user.click(screen.getByRole('button', { name: 'Confirm intake and queue' }));
    expect(await screen.findByText('Buy entry saved')).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ number_of_items: null, container: 'Blue binder' }));
    expect(mocks.create.mock.calls[0][0].notes).not.toContain('Estimated card count');
    await user.click(await screen.findByRole('button', { name: 'Start pricing this buy' }));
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
