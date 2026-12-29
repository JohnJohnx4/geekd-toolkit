import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LootCustomerPortalPage from "./LootCustomerPortalPage";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), login: vi.fn(), send: vi.fn(), google:vi.fn(), portal: vi.fn(), profile: vi.fn(), signedIn: false }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("../hooks/useEmployeeAuth", () => ({ useEmployeeAuth: () => ({ authSession: mocks.signedIn ? { access_token: "test", user: { id: "customer", email: "customer@example.test" } } : null, profile: null, loading: false, logout: vi.fn(), login: mocks.login, loginWithGoogle: mocks.google, isConfigured: true }) }));
vi.mock("./reservationSupabase", () => ({ fetchCustomerPortal: mocks.portal, fetchReservationProfile: mocks.profile, beginGoogleLogin: mocks.send }));
describe("Unified customer portal", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.signedIn = false; mocks.portal.mockResolvedValue({ customers: [], buys: [], queue_count: 2, turnaround_sample_count: 0, recent_median_minutes: null }); });
  it("shows the same email sign-in for customers and employees", () => {
    render(<LootCustomerPortalPage />);
    expect(screen.getByLabelText(/^Email/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Customer tablet" })).toHaveAttribute("href", "/sell");
    expect(mocks.portal).not.toHaveBeenCalled();
  });
  it("starts Google sign-in without exposing history", async () => {
    const user = userEvent.setup(); render(<LootCustomerPortalPage />);
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(screen.queryByLabelText(/^Sign-in code/)).not.toBeInTheDocument();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.portal).not.toHaveBeenCalled();
  });
  it("completes a Google callback and routes an employee", async () => {
    mocks.google.mockResolvedValue({user:{id:"employee"}});
    mocks.profile.mockResolvedValue({is_active:true,role:"manager"});
    window.history.replaceState(null,"","/loot-tracker/customer?code=test");
    try {
      render(<LootCustomerPortalPage />);
      await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({to:"/loot-tracker"}));
      expect(mocks.google).toHaveBeenCalledWith("test");
      expect(window.location.search).toBe("");
    } finally {
      window.history.replaceState(null,"","/");
    }
  });
  it("explains unlinked history and avoids an unsupported time estimate", async () => {
    mocks.signedIn = true; render(<LootCustomerPortalPage />);
    await waitFor(() => expect(mocks.portal).toHaveBeenCalled());
    expect(await screen.findByText(/Ask an employee to link/)).toBeInTheDocument();
    expect(screen.getByText("A reliable turnaround estimate is not available yet.")).toBeInTheDocument();
  });
  it("routes employee password login to employee tools", async () => {
    mocks.login.mockResolvedValue({ user: { id: "employee" } });
    mocks.profile.mockResolvedValue({ is_active: true, role: "manager" });
    const user = userEvent.setup(); render(<LootCustomerPortalPage />);
    await user.type(screen.getByLabelText(/^Email/), "employee@example.test");
    await user.type(screen.getByLabelText(/^Password/), "ExamplePassword123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/loot-tracker" }));
  });
  it("hides previous portal data while refreshing", async () => {
    mocks.signedIn = true;
    const user = userEvent.setup();
    const { rerender } = render(<LootCustomerPortalPage />);
    expect(await screen.findByText("2 buys awaiting or undergoing pricing.")).toBeInTheDocument();
    mocks.portal.mockReturnValue(new Promise(() => {}));
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.getByText("Loading your buys...")).toBeInTheDocument();
    expect(screen.queryByText("2 buys awaiting or undergoing pricing.")).not.toBeInTheDocument();
    mocks.signedIn = false;
    rerender(<LootCustomerPortalPage />);
    expect(screen.getByLabelText(/^Email/)).toBeInTheDocument();
    expect(screen.queryByText("Your buys")).not.toBeInTheDocument();
  });
});
