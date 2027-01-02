import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LootBuyLogPage from "./LootBuyLogPage";
import type { LootBuyLogRecord } from "./reservationSupabase";
import { buyHistoryGroup, getBuyStage } from "../utils/buyStages";
import type { BuyHistoryFilters, BuyHistoryPages, BuyHistoryResponse } from "../services/supabase/buyHistory";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), fetchOne: vi.fn(), start: vi.fn() }));
vi.mock("../services/supabase/buyHistory", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/supabase/buyHistory")>(),
  fetchBuyHistoryPage: async (filters: BuyHistoryFilters, pages: BuyHistoryPages, signal?: AbortSignal) => {
    const fixtures: LootBuyLogRecord[] = await mocks.fetch(filters, pages, signal);
    const result: BuyHistoryResponse = {
      asOf: "2026-12-10T12:00:00Z", counts: {}, groups: {}, held: 0, types: ["Pokemon"], contacts: [],
      settings: { warning_days: 2, severe_days: 5, follow_up_days: 5 },
    };
    for (const fixture of fixtures) {
      const stage = getBuyStage(fixture);
      if (filters.stage && filters.stage !== stage) continue;
      if (filters.search && !fixture.customer_name?.toLowerCase().includes(filters.search.toLowerCase())) continue;
      const group = buyHistoryGroup(stage);
      result.counts[group] = (result.counts[group] ?? 0) + 1;
      const page = pages[group];
      if (page && result.counts[group] > page.offset && result.counts[group] <= page.offset + 50) {
        (result.groups[group] ??= []).push(fixture);
      }
    }
    return result;
  },
}));
vi.mock('../services/supabase/buyWorkflow', () => ({ defaultBuyWorkflowSettings: { warning_days: 2, severe_days: 5, follow_up_days: 5 }, fetchBuyWorkflowSettings: vi.fn().mockResolvedValue({ warning_days: 2, severe_days: 5, follow_up_days: 5 }), fetchBuyContactSummaries: vi.fn().mockResolvedValue([]) }));
vi.mock("../hooks/useEmployeeAuth", () => ({ useEmployeeAuth: () => ({ profile: { staff_profile_id: "staff", display_name: "John" } }) }));
vi.mock("../components/LootBuyPhotos", () => ({ LootBuyPhotos: () => null }));
vi.mock("../components/BuyActivityHistory", () => ({ BuyActivityHistory: () => null }));
vi.mock("../components/BuyWorkflowActions", () => ({ BuyWorkflowActions: () => null }));
vi.mock('../components/BuyParticipants', () => ({ BuyParticipants: () => null }));
vi.mock("./reservationSupabase", () => ({
  fetchLootBuyLogRecord: mocks.fetchOne, assignLootBuyForPricing: mocks.start,
  fetchLootStaffProfiles: vi.fn().mockResolvedValue([]), fetchLootBuyCategories: vi.fn().mockResolvedValue([]),
  fetchEmployeeApprovalRules: vi.fn().mockResolvedValue([{action:'buy_card',threshold:500},{action:'buy_payout',threshold:1000}]),
}));
const row = {
  id: "buy", customer_name: "Waiting Seller", customer_phone: "4075551234", buy_type: "Pokemon",
  submitted_at: "2026-12-08T12:00:00Z", transaction_date: "2026-12-08", is_in_progress: false, total_appraised_value: 0,
  total_cash_offer: 0, cash_ready: false, contact_status: "not_contacted", customer_decision: null,
  accepted_by_staff_ids: [], priced_by_staff_ids: [], purchaser_staff_ids: [], photo_urls: [],
} as unknown as LootBuyLogRecord;

describe("buy stage entry points", () => {
  it('opens the requested buy in the In Progress modal even outside the loaded list', async () => {
    mocks.fetch.mockResolvedValue([]);
    mocks.fetchOne.mockResolvedValue({ ...row, is_in_progress: true });
    render(<LootBuyLogPage sectionId="in_progress" requestedBuyId="buy" />);
    expect(await screen.findByRole('heading', { name: 'Buy in Progress', level: 1 })).toBeInTheDocument();
    expect(mocks.fetchOne).toHaveBeenCalledWith('buy');
  });
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); mocks.fetch.mockResolvedValue([row]); });
  it.each([undefined, { search: 'Waiting' }])('defaults to table view with preferences %s', async (saved) => {
    if (saved) sessionStorage.setItem('geekd.buyLog.filters', JSON.stringify(saved));
    render(<LootBuyLogPage />);
    expect(await screen.findByRole('table')).toHaveTextContent('Waiting Seller');
    expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
  });
  it("pages only the requested group and searches outside the first page", async () => {
    const user = userEvent.setup();
    mocks.fetch.mockResolvedValue(Array.from({length: 52}, (_, i) => ({
      ...row, id: String(i), customer_name: i === 51 ? "End Fixture" : "Waiting Seller " + i,
    })));
    render(<LootBuyLogPage sectionId="needs_pricing" />);
    const more = await screen.findByRole("button", {name: "Load more"});
    expect(screen.queryByText("End Fixture")).not.toBeInTheDocument();
    await user.click(more);
    expect(await screen.findByText("End Fixture")).toBeInTheDocument();
    expect(mocks.fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({asOf: "2026-12-10T12:00:00Z"}),
      {needs_pricing: {offset: 50, sort: "newest"}},
      expect.anything(),
    );
    await user.type(screen.getByRole("textbox", {name: "Search name or phone"}), "End Fixture");
    await waitFor(() => expect(mocks.fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({search: "End Fixture", stage: "needs_pricing"}),
      {needs_pricing: {offset: 0, sort: "newest"}},
      expect.anything(),
    ));
    expect(await screen.findByText("End Fixture")).toBeInTheDocument();
    expect(screen.queryByText("Waiting Seller 0")).not.toBeInTheDocument();
  });
  it("groups payment and contact work together, without losing the action for each buy", async () => {
    const user = userEvent.setup();
    const priced = { ...row, pricing_completed_at: '2026-12-08', total_appraised_value: 100 };
    mocks.fetch.mockResolvedValue([
      row, { ...priced,id:'payment',customer_name:'Payment Seller' },
      { ...priced,id:'pickup',customer_name:'Pickup Seller',cash_ready:true },
      { ...priced,id:'done',customer_name:'Done Seller',customer_decision:'accepted' },
      { ...priced,id:'cancelled',customer_name:'Cancelled Seller',customer_decision:'declined' },
    ]);
    sessionStorage.setItem('geekd.buyLog.filters', JSON.stringify({ view: 'cards' }));
    render(<LootBuyLogPage />);
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
    const needs = await screen.findByRole('button',{name:/Needs Cash \/ Contact/});
    expect(screen.getByRole('button',{name:/^Not Started/})).toBeVisible();
    expect(screen.getByRole('button',{name:/^In Progress/})).toBeVisible();
    await user.click(needs);
    expect(within(screen.getByRole('article',{name:'Buy from Payment Seller'})).getByRole('button',{name:'Add Cash'})).toBeVisible();
    expect(within(screen.getByRole('article',{name:'Buy from Pickup Seller'})).getByRole('button',{name:'Mark contacted'})).toBeVisible();
    await user.click(screen.getByRole('button',{name:/^Done or Cancelled/}));
    expect(within(screen.getByRole('article',{name:'Buy from Done Seller'})).getByText('Done')).toBeVisible();
    expect(within(screen.getByRole('article',{name:'Buy from Cancelled Seller'})).getByText('Cancelled')).toBeVisible();
  });
  it.each(["cards", "table"])("starts an unstarted buy before opening it (%s)", async (view) => {
    const user = userEvent.setup();
    let finish!: () => void;
    mocks.start.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    mocks.fetchOne.mockResolvedValue({ ...row, is_in_progress: true, priced_by_staff_ids: ["staff"] });
    sessionStorage.setItem("geekd.buyLog.needs_pricing.filters", JSON.stringify({ view }));
    render(<LootBuyLogPage sectionId="needs_pricing" />);
    const button = await screen.findByRole("button", { name: /Start Buy/ });
    await user.click(button);
    expect(button).toBeDisabled();
    expect(mocks.start).toHaveBeenCalledWith(row, { staff_profile_id: "staff", actor_label: "John" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => finish());
    expect(await screen.findByRole("heading", { name: "Buy in Progress", level: 1 })).toBeInTheDocument();
    expect(mocks.fetchOne).toHaveBeenCalledWith("buy");
  }, 10000);
  it.each(["needs_payment", "ready_for_pickup"] as const)("opens contextual buy actions from a %s table row", async (stage) => {
    const user = userEvent.setup();
    mocks.fetch.mockResolvedValue([{ ...row, total_appraised_value: 100, pricing_completed_at: '2026-12-08', cash_ready: stage === "ready_for_pickup" }]);
    sessionStorage.setItem(`geekd.buyLog.${stage}.filters`, JSON.stringify({ view: "table" }));
    render(<LootBuyLogPage sectionId={stage} />);
    await user.click(await screen.findByText("Waiting Seller"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});
