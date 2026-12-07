import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LootBuyLogRecord } from "./reservationSupabase";

describe("optional buy edit reasons", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_SUPABASE_URL", "http://localhost:55221");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue({ ok: true, status: 204 });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it.each([["", "No reason provided"], ["   ", "No reason provided"], [" Corrected phone ", "Corrected phone"]])("saves an edit with reason %j", async (reason, expected) => {
    const { updateLootBuyTransactionWithEvent } = await import("./reservationSupabase");
    await updateLootBuyTransactionWithEvent({ id: "buy" } as LootBuyLogRecord, {
      customer_name: "John", customer_phone: "4075551234", transaction_date: "2026-12-06", buy_type: "Pokemon",
      appraised_value: 100, cash_offer: 60, bulk_appraised_value: 0, bulk_cash_offer: 0,
      notes: null, is_in_progress: false, cash_ready: false, contact_status: "not_contacted", customer_decision: null,
      edit_reason: reason, actor_label: "Employee",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).p_edit_reason).toBe(expected);
  });
});
