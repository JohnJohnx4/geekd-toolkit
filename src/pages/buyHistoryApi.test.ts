import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("buy history API filters", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_SUPABASE_URL", "http://localhost:55221");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200, text: async () => "[]" });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('scopes an individual cash log entry to both its ID and its buy', async () => {
    const { fetchLootSafeCashEntries } = await import('./reservationSupabase');
    await fetchLootSafeCashEntries('buy-id', 'entry-id');
    const query = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(query.get('buy_transaction_id')).toBe('eq.buy-id');
    expect(query.get('id')).toBe('eq.entry-id');
  });
  it("filters linked cash entries on the server and leaves the global log unfiltered", async () => {
    const { fetchLootSafeCashEntries } = await import("./reservationSupabase");
    await fetchLootSafeCashEntries("buy-id");
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get("buy_transaction_id")).toBe("eq.buy-id");
    await fetchLootSafeCashEntries();
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.has("buy_transaction_id")).toBe(false);
  });
  it("includes the buy and general customer actions, but not other buys from the same customer", async () => {
    const { fetchLootBuyActivityEvents } = await import("./reservationSupabase");
    await fetchLootBuyActivityEvents("buy-id", "customer-id", 30);
    const query = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(query.get("or")).toBe("(buy_transaction_id.eq.buy-id,and(buy_transaction_id.is.null,customer_id.eq.customer-id))");
    expect(query.get("offset")).toBe("30");
    expect(query.get("limit")).toBe("31");
    expect(query.get("order")).toBe("created_at.desc,id.desc");
  });
  it("uses a direct buy filter when a customer is not provided", async () => {
    const { fetchLootBuyActivityEvents } = await import("./reservationSupabase");
    await fetchLootBuyActivityEvents("buy-id");
    const query = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(query.get("buy_transaction_id")).toBe("eq.buy-id");
    expect(query.has("or")).toBe(false);
  });
});
